---
lede: "An evapotranspiration station for oil palm research in Lahad Datu, Sabah: taken over with a month to go, prepared from 2,000 km away, and installed in two days on a single trip."
architecture:
  - label: "Sensors"
    kind: field
    icon: weather
    detail: "Weather & radiation"
    specs: ["Air temperature · RH · pressure", "Wind speed & direction", "Solar radiation", "Rainfall"]
    edge: "every 10 min"
  - label: "Datalogger"
    kind: field
    icon: logger
    brand: "Campbell Scientific"
    detail: "CR350, calculates ET on the logger"
    specs: ["Programmed in CRBasic", "3 m tripod", "Solar + 40 Ah battery", "6 × 6 m anti-climb fenced plot"]
  - label: "Cellular link"
    kind: link
    icon: cell
    brand: "Campbell Scientific"
    detail: "CELL220 4G modem"
    specs: ["M2M SIM card", "Remote collection + OTA access"]
  - label: "LoggerNet"
    kind: app
    icon: dashboard
    brand: "Campbell Scientific"
    detail: "Desktop data collection"
    specs: ["Downloads the 10-minute tables", "No cloud: the data lives on the CR350"]
  - label: "MPOB"
    kind: people
    icon: people
    detail: "Oil palm research"
    specs: ["ET: how much water oil palms lose"]
architectureNote: "The CR350 logs the weather every 10 minutes and calculates evapotranspiration on the logger itself. MPOB collects the data remotely over 4G with LoggerNet on their desktop."
results:
  - value: "1 mo"
    label: "takeover to handover"
  - value: "2 days"
    label: "station install on site"
  - value: "~2,000 km"
    label: "site prepared remotely"
  - value: "10 min"
    label: "logging interval"
draft: false
---

## Overview

The Malaysian Palm Oil Board (MPOB) wanted an evapotranspiration (ET) station at its research site in Lahad Datu, Sabah. ET is the water lost from the ground and the plants to the air. MPOB uses it to study how much water oil palms lose. The station went in during May 2026. It logs the weather every 10 minutes and works out ET on the spot.

## The challenge

The proposal was a colleague's. When I took the project over in May, only the station hardware had been procured. Nothing else was in place: no site preparation, no fence, no installation plan. I had about a month to get all of it ready.

The site is in Sabah, about 2,000 km from our office in Kuala Lumpur, so everything had to be arranged remotely. That meant coordinating an anti-climb fence manufacturer, the installer and general workers on site, and MPOB themselves. The company also didn't want a return trip. The four days on site had to go right the first time.

## My role

**Project management, logger programming & installation**

I planned the project from the handover onwards and coordinated two to three parties at a time. Before anything shipped to Lahad Datu, I checked and tested every component in our office. On site I led a team of two, plus four general workers who put up the fence. I installed and commissioned the station myself, then trained MPOB's team.

## How it works

The station is a Campbell Scientific CR350 datalogger on a 3 m tripod. It measures air temperature, humidity and pressure, wind speed and direction, solar radiation and rainfall. I programmed the CR350 in CRBasic to log every 10 minutes and calculate ET on the logger, so there's no server or cloud in between. The data stays on the logger until MPOB collects it.

A CELL220 4G modem with an M2M SIM card lets MPOB download the data remotely with LoggerNet on their desktop. A solar panel and a 40 Ah battery keep it running off-grid. The station sits in the middle of a 6 × 6 m plot on gravel, inside a 1.8 m anti-climb fence with a small gate and barbed wire.

## What went wrong, and what I learned

A few months after handover, the logger started recording gibberish. Driving back out to Lahad Datu wasn't practical, so I restarted the logger over the air through the 4G link, and it went back to normal. What I learned: remote access isn't a nice-to-have on a site this far away. It turned a potential flight to Sabah into a fix from my desk.

## Results

The station is live and logging. Because I tested everything in the office first and settled every detail with the fence maker, installer and MPOB beforehand, the station itself took just two days to install, not counting the fence. We finished in one trip, with no return visit. Everything from takeover to handover happened within the month. MPOB now has continuous ET data for its oil palm research.
