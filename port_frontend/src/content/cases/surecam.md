---
lede: "SureCam is the computer-vision brand I started at Surechem: a proof of concept that turns an ordinary CCTV camera into one that spots weapons on its own, with the AI running right next to the camera."
architecture:
  - label: "CCTV camera"
    kind: field
    icon: camera
    detail: "An ordinary camera"
    specs: ["No special hardware", "Live video feed"]
    edge: "video"
  - label: "Edge device"
    kind: field
    icon: edge
    brand: "NVIDIA"
    detail: "Jetson, on site"
    specs: ["Runs the model on every frame", "FP16, layer fusion, frame skipping", "~2× faster inference"]
  - label: "Detection model"
    kind: cloud
    icon: ai
    detail: "YOLOv8, trained by me"
    specs: ["~2,000 labelled images", "Object detection: weapons", "Pose detection: fights"]
  - label: "Alerts & dashboard"
    kind: app
    icon: alert
    detail: "Live, as it happens"
    specs: ["Alert with a snapshot", "Streamed live"]
  - label: "Surechem office"
    kind: people
    icon: people
    detail: "Proof of concept"
    specs: ["Still running in the office"]
architectureNote: "The camera's feed goes straight to a Jetson next to it. The model checks every frame on the spot, and anything it flags pops up on the dashboard as an alert with a snapshot."
results:
  - value: "Oct 2025"
    label: "started"
  - value: "~2,000"
    label: "training images"
  - value: "~2×"
    label: "faster on the Jetson"
  - value: "1"
    label: "camera live in the office"
draft: false
---

## Overview

SureCam is Surechem's computer-vision brand, and I started it on my own initiative in October 2025. The first proof of concept turns an ordinary CCTV camera into a smart one. An AI model running on an NVIDIA Jetson watches the feed and flags weapons and fights, with residential and school monitoring in mind. It has been running in our office ever since.

## The challenge

Most CCTV is only looked at after something has happened. The idea was to have the camera raise the alarm while it's happening.

That came with three constraints. The model had to run in real time on a small device next to the camera, not on a big server. It had to work with ordinary cameras that people already have. And I had to build it alongside my day-to-day work, so time was tight.

## My role

**Initiator & computer-vision developer**

I came up with the idea and built it from the ground up. I collected and labelled the training images, trained the model, got it running fast on the Jetson and streamed the results to a live dashboard.

## How it works

The camera's video feed goes straight to an NVIDIA Jetson sitting next to it, so no footage has to travel anywhere to be checked.

On the Jetson, a YOLOv8 model I trained on about 2,000 labelled images looks at every frame. Object detection picks out people and weapons, and pose detection tracks body keypoints to flag fights.

Running that in real time on a small board took some work. I converted the model to FP16, fused its layers and skipped frames where nothing changes. That made inference roughly twice as fast.

When the model spots something, an alert shows up live on the dashboard with a snapshot of the moment.

## What went wrong, and what I learned

About 2,000 images wasn't enough. I ran out of time to collect more, so the model works but needs more varied data (different lighting, angles and objects) before it's reliable. I also never got the time to polish it into a product. What I learned: in computer vision, the data is the real work, so plan the time for it first.

## Results

SureCam has been running on a camera in our office since October 2025. It proves that an ordinary CCTV camera and a small device on site can detect weapons live. It's the starting point for the SureCam brand.
