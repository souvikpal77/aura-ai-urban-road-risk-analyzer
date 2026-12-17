# AURA Edge Computer-Vision Pipeline (Reference Architecture)

This directory contains the reference Python computer-vision pipeline (`detector_pipeline.py`) designed for fixed-camera municipal deployments.

## Pipeline Stages

1. **Frame Ingestion**: OpenCV (`cv2.VideoCapture`) reads RTSP/MP4 camera feeds.
2. **Detection & Multi-Object Tracking**: YOLO-compatible detector + ByteTrack assigns persistent IDs (`PED-17`, `2W-24`, `CAR-08`) across frames.
3. **Ground-Plane Projection**: Camera homography maps image pixel coordinates into approximate ground-plane coordinates (`pixels_per_meter`).
4. **Deterministic Risk Signal Extraction**: Computes spatial separation, closing velocity, trajectory intersection at closest point of approach, and TTC-style margin.
5. **Event Ingestion**: Posts validated risk events to AURA's backend `POST /api/events` endpoint.

In the hosted web PoC preview, AURA runs deterministic scenario telemetry in-browser and provides real multimodal video-frame analysis via `/api/analyze/frame` (server-side Gemini Interactions API + deterministic scoring).
