---
lede: "Three automatic weather stations at an open-pit tin mine in rural Perak, reporting to the Department of Environment: from first meeting to handover in about three months, delivered end to end."
architecture:
  - label: "Sensors"
    kind: field
    icon: weather
    detail: "Weather + rainfall"
    specs: ["1 station: GMX500 (wind speed & direction, temperature, RH, pressure)", "2 stations: rain gauge only", "6 parameters from 2 sensor types"]
  - label: "Datalogger"
    kind: field
    icon: logger
    brand: "Bivocom"
    detail: "TG452 with Python on board"
    specs: ["Builds an hourly file", "AC charges the battery at night", "Battery through the day"]
    edge: "hourly"
  - label: "Cellular link"
    kind: link
    icon: sim
    detail: "Standard SIM card"
    specs: ["Mobile network"]
    edge: "FTP"
  - label: "Client's server"
    kind: cloud
    icon: server
    detail: "FastAPI + PostgreSQL"
    logos: ["fastapi", "postgresql"]
    specs: ["Ingests every file", "Skips duplicates"]
  - label: "Portal"
    kind: app
    icon: dashboard
    detail: "Live in the control room"
    specs: ["Rainfall", "Map, charts, wind rose", "Exports"]
  - label: "RHT + DoE"
    kind: people
    icon: people
    detail: "Rahman Hydraulic Tin"
    specs: ["Values reported to the Department of Environment"]
architectureNote: "Each TG452 logger builds an hourly file and sends it over the mobile network by FTP to the mine's own server, where it's stored without duplicates and shown live on the portal in the control room."
results:
  - value: "3"
    label: "stations live"
  - value: "6"
    label: "parameters measured"
  - value: "~3 mo"
    label: "first meeting to handover"
  - value: "1 h"
    label: "reporting interval"
draft: false
---

## Overview

Rahman Hydraulic Tin runs an open-pit tin mine in Pengkalan Hulu, Perak. The mine needed an automatic weather station (AWS) to supply values to the Department of Environment (DoE). I first spoke with the client in August 2026 and handed over in October. Three stations are now live, and their data shows on a portal in the mine's control room.

## The challenge

The site is in the middle of nowhere. Getting there takes time, and once you're there, there's little support. That makes troubleshooting hard: a problem you could fix in minutes in the office can mean a long trip back to the mine.

The stations also needed to sit where the data mattered: the highest point of the mine, the barracks, and the mine's waste pool. Each spot needed its own power and a reliable mobile signal.

## My role

**End-to-end delivery**

I ran the project from the first conversation to handover. I configured the loggers, built the data pipeline and the portal, and led the installation with one installer and one intern. I then tested, commissioned and trained the client's team.

## How it works

Between them, the stations carry two sensor types. One station has a GMX500 that measures wind speed and direction, temperature, humidity and pressure. The other two only have rain gauges, for rainfall: six parameters in all.

Each station has a Bivocom TG452 logger running Python on board. Every hour, it builds a file of readings and sends it over the mobile network, on a standard SIM card, by FTP straight to the client's own server. There, a FastAPI service files each reading into PostgreSQL and skips any duplicates, so a resent file never counts twice.

The portal shows the network on a map, with per-station charts, a wind rose, rainfall reports and exports. The rainfall data is what the mine team uses most, live on the screen in their control room.

Power comes from the mine's AC supply, which only runs at night. It charges each station's battery overnight, and the battery carries the station through the day.

## What went wrong, and what I learned

At first, we used a Lambda AC-DC converter to charge the batteries, on someone else's recommendation. I didn't check its specs myself. It couldn't charge the batteries fully overnight, so the stations ran flat during the day and died before the AC came back on. The charging was fixed after I left the company. What I learned: size the charging for the real power window, not the average. And check every recommended part against the spec sheet before it goes to a site this hard to get back to.

## Results

All three stations are live and reporting every hour, measuring six parameters from two sensor types. The values feed the mine's reporting to the Department of Environment and show live on the portal in the control room. From first meeting to handover took about three months.
