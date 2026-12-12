---
lede: "My own initiative: one platform for every station, whatever brand of logger or link it uses. It started as an internal tool and is now sold to clients as SaaS."
architecture:
  - label: "Field stations"
    kind: field
    icon: station
    detail: "Many brands, many links"
    specs: ["100+ stations, mostly JPS", "Campbell · Bivocom · Neon · SenseCAP LoRaWAN", "5 platforms integrated"]
  - label: "Connectors"
    kind: link
    icon: api
    detail: "One per source"
    specs: ["SenseCAP: cloud API", "Neon: API", "Campbell: read over IP", "Bivocom: files over FTP"]
    edge: "one schema"
  - label: "Backend"
    kind: cloud
    icon: server
    detail: "FastAPI on the company server"
    logos: ["fastapi", "python"]
    specs: ["Runs the connectors", "Serves the dashboards"]
  - label: "Database"
    kind: cloud
    icon: database
    detail: "Logger-agnostic PostgreSQL"
    logos: ["postgresql"]
    specs: ["Clients → sites → stations → loggers → sensors", "One time-series store"]
  - label: "Dashboard"
    kind: app
    icon: map
    detail: "Built with Astro"
    logos: ["astro"]
    specs: ["Station map", "Status cards", "Data tables", "Connector dashboards"]
  - label: "Users"
    kind: people
    icon: people
    detail: "Surechem + SaaS clients"
    specs: ["Internal team", "Clients on subscription"]
architectureNote: "Each source keeps its own route in: a vendor API, the logger's own IP address, or files over FTP. STARS's connectors bring them all into one PostgreSQL database, so every station ends up on the same map and dashboards."
results:
  - value: "100+"
    label: "stations connected"
  - value: "5"
    label: "platforms integrated"
  - value: "3"
    label: "ways in: API, IP, FTP"
  - value: "1"
    label: "place for every station"
draft: false
---

## Overview

STARS (Telemetry, Alerts & Reporting) is a platform I started at Surechem in 2025. It brings every station we look after into one place, whatever brand of logger or link it uses. It began as an internal tool. It's now in daily use, with over 100 stations connected, mostly for JPS (Jabatan Pengairan dan Saliran, the Department of Irrigation and Drainage), and it's being sold to clients as SaaS.

## The challenge

Before STARS, station data was scattered. Each manufacturer had its own platform, and some projects had their own one-off dashboards. Checking on a network of stations meant logging in to several systems, each with its own layout and export format. It was all very messy.

Bringing it together was the hard part. Every platform shares its data differently, so pulling it out takes real knowledge of data transfer and protocols. On top of that, the company was also pushing me into sales. I had to build STARS while juggling field installations, sales and presales.

## My role

**Initiator & full-stack developer**

I started STARS and built its foundation myself. I wrote the documentation first: the user requirements, the functional specification, the system design and database schema, and a user guide. I held Q&A sessions with my senior to learn how each existing platform worked and how to get data out of it. I wrote the code with AI-assisted tooling (Claude Code), but I designed and owned the architecture of the whole system. My senior is continuing the build now.

## How it works

Every source gets its own connector. SenseCAP LoRaWAN weather and soil nodes come in through SenseCAP's cloud API, and Neon loggers through Neon's API. Campbell loggers are read directly over their IP address from their built-in web pages. Bivocom loggers send their files over FTP.

Whatever the source, every reading lands in the same logger-agnostic PostgreSQL schema: clients, sites, stations, loggers, sensors and one time series. Adding a new brand only means writing a new connector. The database and the dashboards stay the same.

The backend is FastAPI, running on the company's own server. The front end is built with Astro: a station map, live status cards, data tables, and a dashboard for each platform connector.

## What I learned

The hardest problem wasn't the code. It was understanding five different platforms well enough to get data out of each one reliably. Asking good questions early, and writing the requirements down before building, saved me from rebuilding later. I also learned to keep the core schema generic, so every new source plugs in without changing what's already there.

## Results

STARS is live and in daily use. Five platforms are integrated and more than 100 stations are connected, with more being added. What started as my own side initiative is now a product Surechem sells to its clients.
