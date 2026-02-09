#!/bin/bash

# Deploy built files to ~/pokertracker/dist

set -e

DEST=~/pokertracker/dist

echo "Copying dist files..."
cp -r /home/dave/repos/pttracker/dist/* "$DEST/"

echo "Done! Deployed to $DEST"
