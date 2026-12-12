---
lede: "Public, hyper-local air-quality stations for Kuala Lumpur's new financial district: solar-powered, cloud-connected, and installed without a single hole in the roof."
architecture:
  - label: "Sensors"
    kind: field
    icon: sensor
    detail: "Particulates, gases, weather & noise"
    specs: ["PM1 · PM2.5 · PM4 · PM10", "TSP · TPC", "O₃ · CO · NO₂ · SO₂", "Temp · RH · pressure · dew point", "Sound level"]
    edge: "mixed protocols"
  - label: "Air Pro station"
    kind: field
    icon: station
    brand: "Kunak"
    detail: "All-in-one station with built-in logger"
    specs: ["Solar, off-grid", "Raintree: 1.5 m cross-arm on concrete saddle", "MRT: 2 m + 2 m flanged pole"]
    edge: "every 5 min"
  - label: "Cellular link"
    kind: link
    icon: sim
    detail: "Multi-IMSI SIM"
    specs: ["Built into the station"]
  - label: "Kunak Cloud"
    kind: cloud
    icon: cloud
    brand: "Kunak"
    detail: "Storage & calculated values"
    specs: ["Air-quality index", "Pollutant direction"]
  - label: "Dashboards"
    kind: app
    icon: dashboard
    detail: "Live air quality & comfort"
    specs: ["AQI", "Pollutant direction", "Weather variables"]
  - label: "TRX City"
    kind: people
    icon: people
    detail: "WELL Building Standard"
    specs: ["Public, hyper-local data", "Next: public LED screens (proposed)"]
architectureNote: "Each station runs on its own solar supply and pushes readings every 5 minutes over a multi-network SIM to Kunak Cloud, where TRX sees live AQI, pollutant direction and weather."
results:
  - value: "2"
    label: "stations live"
  - value: "5 min"
    label: "reporting interval"
  - value: "~9 mo"
    label: "proposal to go-live"
  - value: "0"
    label: "roof penetrations"
draft: false
---

## Overview

TRX City, Kuala Lumpur's new financial district, wanted public, hyper-local air monitoring across its compound. The goal was to measure how comfortable the outdoor spaces really are, in a way that supports the WELL Building Standard and is easy for anyone to read. Two stations are now live, at Raintree Plaza and MRT Plaza.

## The challenge

The stations had to measure a lot, reliably, in busy public spaces. Each one tracks particulates (PM1, PM2.5, PM4, PM10, TSP and total particle count), four gases (O₃, CO, NO₂ and SO₂), and weather and comfort variables: temperature, humidity, pressure, dew point and sound level. Pollutant direction and air-quality indices are calculated from those readings.

Each site also came with its own constraints, so each needed its own installation workaround. Raintree Plaza's station sits on top of an elevator shaft, and MRT Plaza's is next to a busy ground-level walkway to the MRT station.

## My role

**Project engineering & installation**

I wrote the proposal and studied which gas analyser and parameters fit the brief. I also wrote the method statement, designed and ran the pole FAT, carried out the HIRARC and produced the installation drawings. I led a team of two on site and three at handover, and acted as the link between three TRX stakeholders, my technical team and management. We made most of the decisions together.

## How it works

Each Kunak Air Pro is an all-in-one station: sensors with different protocols plug into its built-in logger. Every 5 minutes, a multi-IMSI SIM sends the readings to the Kunak Cloud platform, where they appear on dashboards. Because the hardware works out of the box, the real engineering was in power and mounting.

Both stations run on solar, completely independent of mains power. At Raintree Plaza, the brief was to install without drilling into the roof, so the station sits on a 1.5 m cross-arm pole set in a U-shaped concrete saddle block. At MRT Plaza, I designed a 2 m + 2 m flanged pole that comes apart into compact sections, so it's easy to carry to site and put up.

## What went wrong, and what I learned

The hardest part wasn't technical. As the middle man between TRX, my team and management, I spent a lot of the project relaying back and forth. Then the concrete block had to go up onto the elevator shaft, and getting a boom lift into the plaza took several failed plans. That, together with payment processing, cost us two to three weeks. What I learned: plan the logistics of getting heavy items to site as carefully as the install itself. And don't accept a solution or resource just because another party offers it. Verify it properly before you build a plan around it.

## Results

Both stations are live and reporting. They went live during the seasonal haze months, so the data was useful from day one. From proposal to go-live took about nine months, mostly because TRX evaluated several quotations. I've since proposed one or two more stations, at the city park by the Apple Store and the rooftop terrace park, with LED screens showing the live readings to the public. That proposal is awaiting TRX's approval.
