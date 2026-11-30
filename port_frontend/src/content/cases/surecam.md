---
# Case study for SURECAM. Everything below is a template: replace the "✏️" notes with your own
# words (aim for ~400 words in total), then set draft: false.
lede: "My own initiative: turning ordinary CCTV into a smart camera."
# The diagram at the top, left to right. kind: field | link | cloud | app | people
architecture:
  - label: "CCTV cameras"
    detail: "✏️ model / brand"
    kind: field
  - label: "Edge device"
    detail: "✏️ model / brand"
    kind: field
  - label: "Detection model"
    detail: "✏️ model / brand"
    kind: cloud
  - label: "Events & alerts"
    detail: "✏️ model / brand"
    kind: app
  - label: "Security / admin team"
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

My own initiative: turning ordinary CCTV into a smart camera. Edge AI on NVIDIA Jetson flags fights and weapons for residential and school monitoring, and a computer-vision attendance tracker logs who is on site.

> ✏️ **What** (about 60 words): who the client is, what they needed, where it is, and when it ran.

## The challenge

> ✏️ **Why** (about 80 words): what problem were they trying to solve? What made it hard:
> the site, the weather, power, access, deadlines, budget, data quality?

## My role

**Initiator & computer-vision developer**

> ✏️ About 40 words: what you personally owned, who you worked with, and the decisions you made.

## How it works

- Started on my own initiative and built from the ground up
- YOLOv8 pose + object detection for fight and knife detection
- Attendance tracking with computer vision, straight from the camera feed
- Roughly 2x faster inference on Jetson with FP16, layer fusion and frame skipping, streamed live to a dashboard

> ✏️ **How** (about 120 words): walk through the diagram above. Why this hardware and these
> links? How is it powered and protected? How does the data get from the field to the screen?

## What went wrong, and what I learned

> ✏️ About 60 words: one real problem on site or in the code, and how you fixed it.

## Results

> ✏️ About 40 words: what's live now, the numbers in the strip above, and what the client does
> with the data.
