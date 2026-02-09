import sqlite3 from 'sqlite3';
import { Session, SessionStats } from '../models/Session';

const DB_PATH = process.env.DB_PATH || './poker.db';

let db: sqlite3.Database;

export function getDb(): sqlite3.Database {
  return db;
}

export function initDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    db = new sqlite3.Database(DB_PATH, (err) => {
      if (err) {
        reject(err);
        return;
      }

      // Create sessions table with updated schema (includes 'online' game type)
      const createTable = `
        CREATE TABLE IF NOT EXISTS sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL,
          game_type TEXT NOT NULL CHECK(game_type IN ('cash', 'tournament', 'online')),
          sub_type TEXT,
          buy_in REAL NOT NULL,
          cash_out REAL,
          profit REAL,
          duration INTEGER,
          location TEXT,
          game TEXT,
          blinds TEXT,
          notes TEXT,
          is_active BOOLEAN DEFAULT 1,
          end_date TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `;

      db.run(createTable, (err) => {
        if (err) {
          reject(err);
          return;
        }

        // Migrate: if old CHECK constraint exists, recreate table with updated one
        migrateCheckConstraint()
          .then(() => migrateColumns())
          .then(() => migrateOnlineTransactions())
          .then(resolve)
          .catch(reject);
      });
    });
  });
}

// Recreate sessions table if it has the old CHECK constraint (cash/tournament only)
function migrateCheckConstraint(): Promise<void> {
  return new Promise((resolve, reject) => {
    db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='sessions'", [], (err, row: any) => {
      if (err) { reject(err); return; }
      if (!row) { resolve(); return; }

      // If the constraint already includes 'online', no migration needed
      if (row.sql.includes("'online'")) {
        resolve();
        return;
      }

      console.log('Migrating sessions table to support online game type...');

      // SQLite can't ALTER CHECK constraints, so we recreate the table
      const queries = [
        `ALTER TABLE sessions RENAME TO sessions_old`,
        `CREATE TABLE sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL,
          game_type TEXT NOT NULL CHECK(game_type IN ('cash', 'tournament', 'online')),
          sub_type TEXT,
          buy_in REAL NOT NULL,
          cash_out REAL,
          profit REAL,
          duration INTEGER,
          location TEXT,
          game TEXT,
          blinds TEXT,
          notes TEXT,
          is_active BOOLEAN DEFAULT 1,
          end_date TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        `INSERT INTO sessions (id, date, game_type, sub_type, buy_in, cash_out, profit, duration, location, game, blinds, notes, is_active, end_date, created_at, updated_at)
         SELECT id, date, game_type, sub_type, buy_in, cash_out, profit, duration, location, game, blinds, notes, is_active, end_date, created_at, updated_at
         FROM sessions_old`,
        `DROP TABLE sessions_old`
      ];

      db.run('BEGIN TRANSACTION', (err) => {
        if (err) { reject(err); return; }

        let i = 0;
        const runNext = () => {
          if (i >= queries.length) {
            db.run('COMMIT', (err) => {
              if (err) { reject(err); return; }
              console.log('Sessions table migrated successfully');
              resolve();
            });
            return;
          }
          db.run(queries[i], (err) => {
            if (err) {
              db.run('ROLLBACK', () => reject(err));
              return;
            }
            i++;
            runNext();
          });
        };
        runNext();
      });
    });
  });
}

// Add any missing columns
function migrateColumns(): Promise<void> {
  return new Promise((resolve, reject) => {
    db.all("PRAGMA table_info(sessions)", [], (err, columns) => {
      if (err) { reject(err); return; }

      const columnNames = columns.map((col: any) => col.name);
      const alterQueries: string[] = [];

      if (!columnNames.includes('end_date')) {
        alterQueries.push("ALTER TABLE sessions ADD COLUMN end_date TEXT");
      }
      if (!columnNames.includes('game')) {
        alterQueries.push("ALTER TABLE sessions ADD COLUMN game TEXT");
      }
      if (!columnNames.includes('blinds')) {
        alterQueries.push("ALTER TABLE sessions ADD COLUMN blinds TEXT");
      }
      if (!columnNames.includes('sub_type')) {
        alterQueries.push("ALTER TABLE sessions ADD COLUMN sub_type TEXT");
      }

      // Create hand_notes table
      alterQueries.push(`
        CREATE TABLE IF NOT EXISTS hand_notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id INTEGER NOT NULL,
          hand_cards TEXT,
          position TEXT,
          result TEXT,
          note_text TEXT NOT NULL,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (session_id) REFERENCES sessions (id) ON DELETE CASCADE
        )
      `);

      let completed = 0;
      const total = alterQueries.length;

      if (total === 0) { resolve(); return; }

      alterQueries.forEach((query) => {
        db.run(query, (err) => {
          if (err) {
            if (!err.message.includes('duplicate') && !err.message.includes('already exists')) {
              console.warn(`Could not execute: ${query}`, err.message);
            }
          }
          completed++;
          if (completed === total) { resolve(); }
        });
      });
    });
  });
}

// Migrate old external transactions into the sessions table as online entries
function migrateOnlineTransactions(): Promise<void> {
  return new Promise((resolve, reject) => {
    // Check if old transactions table exists
    db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='transactions'", [], (err, row) => {
      if (err) {
        reject(err);
        return;
      }

      if (!row) {
        // No transactions table, nothing to migrate
        resolve();
        return;
      }

      // Check if we already migrated (any online sessions exist)
      db.get("SELECT COUNT(*) as count FROM sessions WHERE game_type = 'online'", [], (err, result: any) => {
        if (err) {
          reject(err);
          return;
        }

        if (result.count > 0) {
          // Already migrated, drop old tables
          dropOldTables().then(resolve).catch(reject);
          return;
        }

        // Migrate external transactions
        const migrateSql = `
          INSERT INTO sessions (date, game_type, sub_type, buy_in, cash_out, profit, duration, location, notes, is_active)
          SELECT
            transaction_date,
            'online',
            CASE WHEN type = 'Purchase - Credit Card' THEN 'deposit' ELSE 'withdrawal' END,
            0,
            ABS(amount),
            CASE WHEN type = 'Purchase - Credit Card' THEN -ABS(amount) ELSE ABS(amount) END,
            0,
            'Online',
            type,
            0
          FROM transactions
          WHERE is_external = 1
        `;

        db.run(migrateSql, (err) => {
          if (err) {
            console.warn('Migration of online transactions failed:', err.message);
          } else {
            console.log('Successfully migrated online transactions to sessions table');
          }
          dropOldTables().then(resolve).catch(reject);
        });
      });
    });
  });
}

function dropOldTables(): Promise<void> {
  return new Promise((resolve) => {
    const dropQueries = [
      "DROP TABLE IF EXISTS transactions",
      "DROP TABLE IF EXISTS accounts",
      "DROP TABLE IF EXISTS transaction_types",
      "DROP VIEW IF EXISTS account_real_money_balance"
    ];

    let completed = 0;
    dropQueries.forEach(query => {
      db.run(query, () => {
        completed++;
        if (completed === dropQueries.length) {
          resolve();
        }
      });
    });
  });
}

export function getAllSessions(category?: string, year?: string): Promise<Session[]> {
  return new Promise((resolve, reject) => {
    const conditions: string[] = [];
    const params: any[] = [];

    if (category && category !== 'all') {
      conditions.push('game_type = ?');
      params.push(category);
    }
    if (year && year !== 'all') {
      conditions.push("strftime('%Y', date) = ?");
      params.push(year);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const sql = `
      SELECT
        id,
        date,
        end_date as endDate,
        game_type as gameType,
        sub_type as subType,
        buy_in as buyIn,
        cash_out as cashOut,
        profit,
        duration,
        location,
        game,
        blinds,
        notes,
        is_active as isActive,
        created_at as createdAt,
        updated_at as updatedAt
      FROM sessions
      ${whereClause}
      ORDER BY date DESC
    `;

    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows as Session[]);
      }
    });
  });
}

export function createSession(session: Omit<Session, 'id'>): Promise<Session> {
  return new Promise((resolve, reject) => {
    const sql = `
      INSERT INTO sessions (date, end_date, game_type, sub_type, buy_in, cash_out, profit, duration, location, game, blinds, notes, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      session.date,
      session.endDate || null,
      session.gameType,
      session.subType || null,
      session.buyIn,
      session.cashOut !== undefined && session.cashOut !== null ? session.cashOut : null,
      session.profit !== undefined && session.profit !== null ? session.profit : null,
      session.duration || null,
      session.location || null,
      session.game || null,
      session.blinds || null,
      session.notes || null,
      session.isActive ? 1 : 0
    ];

    db.run(sql, params, function(err) {
      if (err) {
        reject(err);
      } else {
        getSessionById(this.lastID).then(resolve).catch(reject);
      }
    });
  });
}

export function updateSession(id: number, updates: Partial<Session>): Promise<Session> {
  return new Promise((resolve, reject) => {
    const fields: string[] = [];
    const params: any[] = [];

    if (updates.cashOut !== undefined) {
      fields.push('cash_out = ?');
      params.push(updates.cashOut);
    }
    if (updates.profit !== undefined) {
      fields.push('profit = ?');
      params.push(updates.profit);
    }
    if (updates.duration !== undefined) {
      fields.push('duration = ?');
      params.push(updates.duration);
    }
    if (updates.endDate !== undefined) {
      fields.push('end_date = ?');
      params.push(updates.endDate);
    }
    if (updates.notes !== undefined) {
      fields.push('notes = ?');
      params.push(updates.notes);
    }
    if (updates.isActive !== undefined) {
      fields.push('is_active = ?');
      params.push(updates.isActive ? 1 : 0);
    }
    if (updates.subType !== undefined) {
      fields.push('sub_type = ?');
      params.push(updates.subType);
    }

    fields.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id);

    const sql = `UPDATE sessions SET ${fields.join(', ')} WHERE id = ?`;

    db.run(sql, params, (err) => {
      if (err) {
        reject(err);
      } else {
        getSessionById(id).then(resolve).catch(reject);
      }
    });
  });
}

export function deleteSession(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const sql = 'DELETE FROM sessions WHERE id = ?';

    db.run(sql, [id], (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export function getSessionById(id: number): Promise<Session> {
  return new Promise((resolve, reject) => {
    const sql = `
      SELECT
        id,
        date,
        end_date as endDate,
        game_type as gameType,
        sub_type as subType,
        buy_in as buyIn,
        cash_out as cashOut,
        profit,
        duration,
        location,
        game,
        blinds,
        notes,
        is_active as isActive,
        created_at as createdAt,
        updated_at as updatedAt
      FROM sessions
      WHERE id = ?
    `;

    db.get(sql, [id], (err, row) => {
      if (err) {
        reject(err);
      } else if (!row) {
        reject(new Error('Session not found'));
      } else {
        resolve(row as Session);
      }
    });
  });
}

export function getSessionStats(category?: string, year?: string): Promise<SessionStats> {
  return new Promise((resolve, reject) => {
    const conditions: string[] = [];
    const params: any[] = [];

    if (category && category !== 'all') {
      conditions.push('game_type = ?');
      params.push(category);
    } else {
      // Exclude online transactions from session stats — they're not poker sessions
      conditions.push("game_type != 'online'");
    }
    if (year && year !== 'all') {
      conditions.push("strftime('%Y', date) = ?");
      params.push(year);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const sql = `
      SELECT
        COUNT(*) as totalSessions,
        SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as activeSessions,
        SUM(buy_in) as totalBuyIns,
        SUM(CASE WHEN cash_out IS NOT NULL THEN cash_out ELSE 0 END) as totalCashOuts,
        SUM(CASE WHEN profit IS NOT NULL THEN profit ELSE 0 END) as totalProfit,
        AVG(buy_in) as avgBuyIn,
        AVG(CASE WHEN cash_out IS NOT NULL THEN cash_out ELSE NULL END) as avgCashOut,
        AVG(CASE WHEN profit IS NOT NULL THEN profit ELSE NULL END) as avgProfit,
        MAX(CASE WHEN profit IS NOT NULL THEN profit ELSE NULL END) as biggestWin,
        MIN(CASE WHEN profit IS NOT NULL THEN profit ELSE NULL END) as biggestLoss,
        SUM(CASE WHEN duration IS NOT NULL THEN duration ELSE 0 END) as totalMinutes,
        COUNT(CASE WHEN profit > 0 THEN 1 ELSE NULL END) * 100.0 / COUNT(CASE WHEN profit IS NOT NULL THEN 1 ELSE NULL END) as winRate
      FROM sessions
      ${whereClause}
    `;

    db.get(sql, params, (err, row: any) => {
      if (err) {
        reject(err);
      } else {
        const totalHours = (row.totalMinutes || 0) / 60;
        const hourlyRate = totalHours > 0 ? (row.totalProfit || 0) / totalHours : 0;

        resolve({
          totalSessions: row.totalSessions || 0,
          activeSessions: row.activeSessions || 0,
          totalBuyIns: row.totalBuyIns || 0,
          totalCashOuts: row.totalCashOuts || 0,
          totalProfit: row.totalProfit || 0,
          winRate: row.winRate || 0,
          avgBuyIn: row.avgBuyIn || 0,
          avgCashOut: row.avgCashOut || 0,
          avgProfit: row.avgProfit || 0,
          biggestWin: row.biggestWin || 0,
          biggestLoss: row.biggestLoss || 0,
          totalHours: totalHours,
          hourlyRate: hourlyRate
        });
      }
    });
  });
}

export function addHandNote(sessionId: number, handNote: {
  handCards?: string;
  position?: string;
  result?: string;
  noteText: string;
}): Promise<any> {
  return new Promise((resolve, reject) => {
    const sql = `
      INSERT INTO hand_notes (session_id, hand_cards, position, result, note_text)
      VALUES (?, ?, ?, ?, ?)
    `;

    const params = [
      sessionId,
      handNote.handCards || null,
      handNote.position || null,
      handNote.result || null,
      handNote.noteText
    ];

    db.run(sql, params, function(err) {
      if (err) {
        reject(err);
      } else {
        resolve({
          id: this.lastID,
          sessionId,
          ...handNote,
          timestamp: new Date().toISOString()
        });
      }
    });
  });
}

export function getHandNotes(sessionId: number): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const sql = `
      SELECT
        id,
        session_id as sessionId,
        hand_cards as handCards,
        position,
        result,
        note_text as noteText,
        timestamp
      FROM hand_notes
      WHERE session_id = ?
      ORDER BY timestamp ASC
    `;

    db.all(sql, [sessionId], (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows || []);
      }
    });
  });
}

export function deleteHandNote(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const sql = 'DELETE FROM hand_notes WHERE id = ?';

    db.run(sql, [id], (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export function getYearProgress(year: number, category: string = 'all'): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const conditions = ["strftime('%Y', date) = ?", "is_active = 0"];
    const params: any[] = [year.toString()];

    if (category !== 'all') {
      conditions.push('game_type = ?');
      params.push(category);
    }

    const sql = `
      SELECT
        strftime('%Y-%m-%d', date) as date,
        SUM(CASE WHEN profit IS NOT NULL THEN profit ELSE 0 END) as dailyProfit
      FROM sessions
      WHERE ${conditions.join(' AND ')}
      GROUP BY strftime('%Y-%m-%d', date)
      ORDER BY date ASC
    `;

    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        let cumulativeProfit = 0;
        const progressData = (rows || []).map((row: any) => {
          cumulativeProfit += row.dailyProfit;
          return {
            date: row.date,
            dailyProfit: row.dailyProfit,
            cumulativeProfit: cumulativeProfit
          };
        });
        resolve(progressData);
      }
    });
  });
}

export function getAvailableYears(): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const sql = `
      SELECT DISTINCT strftime('%Y', date) as year
      FROM sessions
      WHERE date IS NOT NULL
      ORDER BY year DESC
    `;

    db.all(sql, [], (err, rows) => {
      if (err) {
        reject(err);
      } else {
        const years = (rows || []).map((row: any) => parseInt(row.year)).filter(year => !isNaN(year));
        resolve(years);
      }
    });
  });
}

export function getProgressData(period: string, category: string = 'all'): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const conditions = ['is_active = 0'];
    const params: any[] = [];

    if (category !== 'all') {
      conditions.push('game_type = ?');
      params.push(category);
    }

    const whereClause = conditions.join(' AND ');
    let sql: string;

    if (period === 'quarterly') {
      sql = `
        SELECT
          strftime('%Y', date) || '-Q' || ((CAST(strftime('%m', date) AS INTEGER) - 1) / 3 + 1) as period,
          SUM(CASE WHEN profit IS NOT NULL THEN profit ELSE 0 END) as periodProfit
        FROM sessions
        WHERE ${whereClause}
        GROUP BY period
        ORDER BY period ASC
      `;
    } else {
      sql = `
        SELECT
          strftime('%Y', date) as period,
          SUM(CASE WHEN profit IS NOT NULL THEN profit ELSE 0 END) as periodProfit
        FROM sessions
        WHERE ${whereClause}
        GROUP BY period
        ORDER BY period ASC
      `;
    }

    db.all(sql, params, (err, rows) => {
      if (err) {
        console.error('SQL Error in getProgressData:', err);
        reject(err);
      } else {
        let cumulativeProfit = 0;
        const progressData = (rows || []).map((row: any) => {
          cumulativeProfit += row.periodProfit || 0;
          return {
            period: row.period,
            periodProfit: row.periodProfit || 0,
            cumulativeProfit: cumulativeProfit
          };
        });
        resolve(progressData);
      }
    });
  });
}

export function getTotals(year?: string): Promise<{all: number, cash: number, tournament: number, online: number}> {
  return new Promise((resolve, reject) => {
    const conditions = ['is_active = 0'];
    const params: any[] = [];

    if (year && year !== 'all') {
      conditions.push("strftime('%Y', date) = ?");
      params.push(year);
    }

    const whereClause = conditions.join(' AND ');

    const sql = `
      SELECT
        COALESCE(SUM(profit), 0) as allTotal,
        COALESCE(SUM(CASE WHEN game_type = 'cash' THEN profit ELSE 0 END), 0) as cashTotal,
        COALESCE(SUM(CASE WHEN game_type = 'tournament' THEN profit ELSE 0 END), 0) as tournamentTotal,
        COALESCE(SUM(CASE WHEN game_type = 'online' THEN profit ELSE 0 END), 0) as onlineTotal
      FROM sessions
      WHERE ${whereClause}
    `;

    db.get(sql, params, (err, row: any) => {
      if (err) reject(err);
      else resolve({
        all: row.allTotal,
        cash: row.cashTotal,
        tournament: row.tournamentTotal,
        online: row.onlineTotal
      });
    });
  });
}

export function getWeeklyProgressData(period: string, category: string = 'all', year?: string): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const endDate = new Date();
    let startDate = new Date();

    switch(period) {
      case '1m':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      case '3m':
        startDate.setMonth(startDate.getMonth() - 3);
        break;
      case '6m':
        startDate.setMonth(startDate.getMonth() - 6);
        break;
      case '12m':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
      case 'all':
        startDate = new Date('2000-01-01');
        break;
    }

    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    const conditions = [
      'is_active = 0',
      'date(date) >= date(?)',
      'date(date) <= date(?)'
    ];
    const params: any[] = [startDateStr, endDateStr];

    if (category !== 'all') {
      conditions.push('game_type = ?');
      params.push(category);
    }
    if (year && year !== 'all') {
      conditions.push("strftime('%Y', date) = ?");
      params.push(year);
    }

    const sql = `
      SELECT
        strftime('%Y-%W', date) as yearWeek,
        MIN(date(date, 'weekday 0', '-6 days')) as week,
        SUM(CASE WHEN profit IS NOT NULL THEN profit ELSE 0 END) as weeklyProfit
      FROM sessions
      WHERE ${conditions.join(' AND ')}
      GROUP BY yearWeek
      ORDER BY yearWeek ASC
    `;

    db.all(sql, params, (err, rows) => {
      if (err) {
        console.error('SQL Error in getWeeklyProgressData:', err);
        reject(err);
      } else {
        let cumulativeProfit = 0;
        const progressData = (rows || []).map((row: any) => {
          cumulativeProfit += row.weeklyProfit || 0;
          return {
            yearWeek: row.yearWeek,
            week: row.week,
            weeklyProfit: row.weeklyProfit || 0,
            cumulativeProfit: cumulativeProfit
          };
        });
        resolve(progressData);
      }
    });
  });
}

export function getMonthlyTotals(year?: string): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const conditions = ['is_active = 0'];
    const params: any[] = [];

    if (year && year !== 'all') {
      conditions.push("strftime('%Y', date) = ?");
      params.push(year);
    }

    const sql = `
      SELECT
        strftime('%Y-%m', date) as month,
        COALESCE(SUM(CASE WHEN game_type = 'cash' THEN profit ELSE 0 END), 0) as cash,
        COUNT(CASE WHEN game_type = 'cash' THEN 1 END) as cashSessions,
        COALESCE(SUM(CASE WHEN game_type = 'tournament' THEN profit ELSE 0 END), 0) as tournament,
        COUNT(CASE WHEN game_type = 'tournament' THEN 1 END) as tournamentSessions,
        COALESCE(SUM(CASE WHEN game_type = 'online' THEN profit ELSE 0 END), 0) as online,
        COUNT(CASE WHEN game_type = 'online' THEN 1 END) as onlineTransactions,
        COALESCE(SUM(profit), 0) as total,
        COUNT(CASE WHEN game_type != 'online' THEN 1 END) as totalSessions
      FROM sessions
      WHERE ${conditions.join(' AND ')}
      GROUP BY month
      ORDER BY month ASC
    `;

    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

export function getYearlySummary(): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const sql = `
      SELECT
        strftime('%Y', date) as year,
        COALESCE(SUM(CASE WHEN game_type = 'cash' THEN profit ELSE 0 END), 0) as cash,
        COUNT(CASE WHEN game_type = 'cash' THEN 1 END) as cashSessions,
        COALESCE(SUM(CASE WHEN game_type = 'tournament' THEN profit ELSE 0 END), 0) as tournament,
        COUNT(CASE WHEN game_type = 'tournament' THEN 1 END) as tournamentSessions,
        COALESCE(SUM(CASE WHEN game_type = 'online' THEN profit ELSE 0 END), 0) as online,
        COUNT(CASE WHEN game_type = 'online' THEN 1 END) as onlineTransactions,
        COALESCE(SUM(profit), 0) as total,
        COUNT(CASE WHEN game_type != 'online' THEN 1 END) as totalSessions
      FROM sessions
      WHERE is_active = 0
      GROUP BY year
      ORDER BY year ASC
    `;

    db.all(sql, [], (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}
