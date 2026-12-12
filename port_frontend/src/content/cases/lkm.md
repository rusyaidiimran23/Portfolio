---
lede: "Lembaga Koko Malaysia's cocoa estates kept their tree records on paper grids. I turned them into a live map of every tree: 200+ plots across three estates."
architecture:
  - label: "Paper tree grids"
    kind: field
    icon: file
    detail: "Hand-marked surveys"
    specs: ["One letter per tree", "x cocoa · c coconut · s sapling · m dead · o empty"]
    edge: "checked against"
  - label: "Satellite maps"
    kind: field
    icon: map
    detail: "The real layout"
    specs: ["Each plot traced by hand", "Rows matched to the ground"]
    edge: "traced to"
  - label: "GeoJSON"
    kind: link
    icon: file
    detail: "Plots + trees"
    specs: ["One shape per plot", "One point per tree"]
  - label: "Database"
    kind: cloud
    icon: database
    detail: "Stored once, loaded live"
    specs: ["The map reads from it on every load"]
  - label: "Estate map"
    kind: app
    icon: map
    detail: "Every tree, on the map"
    specs: ["Per-plot tree counts", "Cocoa, coconut, dead, replanting, empty"]
  - label: "LKM"
    kind: people
    icon: people
    detail: "Lembaga Koko Malaysia"
    specs: ["Bagan Datuk · Jengka · Kota Kinabalu"]
architectureNote: "Each paper grid was checked against satellite imagery and traced plot by plot into GeoJSON. The shapes live in the database, and the map loads them fresh every time it opens."
results:
  - value: "200+"
    label: "plots digitised"
  - value: "3"
    label: "estates across Malaysia"
  - value: "Every"
    label: "tree on the map"
  - value: "2"
    label: "years (2025–2026)"
draft: false
---

## Overview

Lembaga Koko Malaysia (LKM), the Malaysian Cocoa Board, needed one digital system to run its cocoa estates. Our team built that platform over 2025 and 2026. My part was the tree map: turning the estates' hardcopy tree-grid surveys into a live digital map of every tree. That covers more than 200 plots across three estates, in Bagan Datuk, Jengka and Kota Kinabalu.

## The challenge

Every plot's trees were recorded by hand on a paper grid, with one letter per tree: x for cocoa, c for coconut, s for a sapling (replanting), m for a dead tree and o for an empty spot.

Paper doesn't line up with the ground. Some rows were hard to read, and some plots on paper didn't match the real layout of the estate. A grid can't simply be typed in; each one has to be checked against where the trees actually stand.

## My role

**Tree-map digitisation**

I digitised the tree grids and built the map data, working alongside a senior programmer on the wider platform.

## How it works

For each plot, I compared the paper grid with a satellite map of the estate and traced the plot on the map, one by one. The result is GeoJSON: an outline for each plot and a point for each tree, marked with what grows there.

The GeoJSON is stored in the database, so the map always loads the latest version whenever the page opens. LKM can see every plot on one map and how many cocoa trees, coconut palms, dead trees, saplings and empty spots each one has.

## What was hard, and what I learned

Nothing broke, but the paper fought back. Unclear rows and plots that didn't match the real layout meant every grid had to be checked by eye against the satellite view before I could trust it. What I learned: digitising old records is mostly careful checking. The satellite map was the source of truth, and the paper was the starting point.

## Results

More than 200 plots across three estates are now on one live map, with every tree in its place. What used to live in paper files is now something LKM can open, read and update.
