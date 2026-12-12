---
lede: "Sent out to do sales, I cold-pitched the one place I knew inside out: a weather, track-surface and air-quality system for Sepang International Circuit, with a proof of concept on the scoreboard during the 2026 Porsche Cup."
# The diagram shows the full system I proposed; the POC was the first piece of it.
architecture:
  - label: "Weather stations"
    kind: field
    icon: weather
    brand: "Kunak"
    detail: "On the scoreboard towers"
    specs: ["Temperature · RH · wind · rain", "On-site forecast"]
  - label: "Track sensors"
    kind: field
    icon: sensor
    brand: "Apogee"
    detail: "Infrared, over the track"
    specs: ["Asphalt surface temperature", "Non-contact: nothing on the racing line"]
  - label: "Air-quality station"
    kind: field
    icon: particles
    brand: "Kunak"
    detail: "At the grandstand"
    specs: ["Particulates & gases", "For spectators, marshals and staff"]
    edge: "solar powered"
  - label: "4G + radio"
    kind: link
    icon: cell
    detail: "No mains needed"
    specs: ["Every unit off-grid on solar"]
  - label: "STARS"
    kind: app
    icon: dashboard
    detail: "My platform, one dashboard"
    specs: ["Weather, track and air data together"]
  - label: "Race control"
    kind: people
    icon: people
    detail: "Sees it live"
    specs: ["Track temperature", "Air quality", "On-site forecast"]
architectureNote: "The full proposal: three kinds of sensors around the circuit, all solar powered, sending over 4G and radio into one STARS dashboard for race control. The proof of concept was one Davis Vantage Pro weather station on the scoreboard, read on its own tablet display."
results:
  - value: "3"
    label: "sensing systems proposed"
  - value: "1"
    label: "POC station on the scoreboard"
  - value: "2026"
    label: "Porsche Cup POC"
draft: false
---

## Overview

Sepang International Circuit hosts MotoGP and the Porsche Cup, but conditions on the circuit change fast. I proposed a system that measures them where they matter: the weather around the circuit, the temperature of the asphalt itself, and the air quality for the people in the stands. In 2026 I ran a proof of concept on the scoreboard during the Porsche Cup.

## The challenge

This one didn't start with a client. I was asked to do sales, with no leads and no idea where to start. Cold sales is hard for an engineer, so I went where I could at least talk shop: a race track. Motorsport is my passion, so I knew what race control and teams care about, like how hot the track is and when the next storm will hit.

The hard part was getting taken seriously as a walk-in. A proposal document alone wasn't going to do it. Sepang needed to see something working on their own circuit.

## My role

**Initiator, proposal & proof of concept**

The idea was mine from the start. I approached Sepang myself, wrote the technical proposal, chose the hardware and planned where each unit would go. Then I set up the proof of concept on the scoreboard and took it down again after the event.

## How it works

The proposal combines three systems. Kunak weather stations on the scoreboard towers measure the conditions and give an on-site forecast. Apogee infrared sensors point at the track and read the asphalt temperature without touching the racing line. A Kunak air-quality station at the grandstand covers the spectators, marshals and staff.

Every unit runs on solar, so nothing needs mains power. They send their readings over 4G and radio into STARS, the platform I built, so race control sees track temperature, air quality and the forecast on one screen.

For the proof of concept I kept it simple: one Davis Vantage Pro weather station on the scoreboard, with a tablet display showing the live readings.

## What went wrong, and what I learned

Cold-pitching felt like the wrong job for me, but it taught me to pitch what I know. Because I understood how a race weekend runs, I could talk about track temperature and rain timing in race control's terms instead of reading out a spec sheet. It's what got a station onto their scoreboard.

## Results

The proof of concept ran on the scoreboard during the 2026 Porsche Cup, giving live weather readings at the circuit, and was uninstalled after the event. The full system, with infrared track sensors, air quality and one dashboard, is written up and ready as a proposal.
