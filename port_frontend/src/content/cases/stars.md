---
# Case study for STARS. Everything below is a template: replace the "✏️" notes with your own
# words (aim for ~400 words in total), then set draft: false.
lede: "My own initiative: one platform that takes in data from many different loggers and sources, so every station, whatever brand or link it uses, ends up on the same map, dashboards and alerts."
# The diagram at the top, left to right. kind: field | link | cloud | app | people
architecture:
  - label: "Loggers & data sources"
    detail: "✏️ model / brand"
    kind: field
  - label: "Ingest API"
    detail: "✏️ model / brand"
    kind: cloud
  - label: "Database"
    detail: "✏️ model / brand"
    kind: cloud
  - label: "Dashboard, map & alerts"
    detail: "✏️ model / brand"
    kind: app
  - label: "Users"
    detail: "✏️ model / brand"
    kind: people
architectureNote: "✏️ One line on how data moves through it, e.g. readings every 10 minutes over 4G."
# Headline numbers for the results strip (leave empty to hide it)
results:
  - value: "✏️ 3"
    label: "stations installed"
  - value: "✏️ 99%"
    label: "data availability"
draft: true
---

## Overview

My own initiative: one platform that takes in data from many different loggers and sources, so every station, whatever brand or link it uses, ends up on the same map, dashboards and alerts.

> ✏️ **What** (about 60 words): who the client is, what they needed, where it is, and when it ran.

## The challenge

> ✏️ **Why** (about 80 words): what problem were they trying to solve? What made it hard:
> the site, the weather, power, access, deadlines, budget, data quality?

## My role

**Initiator & full-stack developer**

> ✏️ About 40 words: what you personally owned, who you worked with, and the decisions you made.

## How it works

- Started and built on my own initiative to replace one-off dashboards per project
- Ingests data from multiple, different loggers and sources, including the SenseCAP cloud API for LoRaWAN weather and soil nodes
- Designed a logger-agnostic PostgreSQL schema: clients, sites, stations, loggers, sensors, time series
- Dashboard with a station map, live status cards and data tables

> ✏️ **How** (about 120 words): walk through the diagram above. Why this hardware and these
> links? How is it powered and protected? How does the data get from the field to the screen?

## What went wrong, and what I learned

> ✏️ About 60 words: one real problem on site or in the code, and how you fixed it.

## Results

> ✏️ About 40 words: what's live now, the numbers in the strip above, and what the client does
> with the data.
