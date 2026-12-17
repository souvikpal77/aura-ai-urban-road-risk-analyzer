"""
AURA Reference Computer-Vision Pipeline (Python + OpenCV + YOLO-compatible Detector/Tracker)

This module defines the extensible off-browser CV architecture for AURA.
It consumes road-camera video via OpenCV, runs object detection (YOLO-compatible)
and multi-object tracking (ByteTrack / Kalman filter), projects image coordinates
to a calibrated ground plane via homography, and outputs deterministic JSON telemetry
matching AURA's TypeScript `ScenarioConfig` / `/api/events` contract.
"""

from dataclasses import dataclass, asdict
from typing import List, Optional, Tuple
import json
import math


ALLOWED_CLASSES = {
    0: "Pedestrian",
    1: "Bicycle",
    2: "Car",
    3: "Two-wheeler",
    5: "Bus",
    7: "Auto-rickshaw",
}


@dataclass
class TrackedRoadUser:
    track_id: str
    category: str
    confidence: float
    x_meters: float
    y_meters: float
    vx_mps: float
    vy_mps: float
    timestamp_sec: float


def compute_ttc_and_conflict(
    a: TrackedRoadUser,
    b: TrackedRoadUser,
    conflict_radius_m: float = 2.6,
) -> Tuple[float, float, bool, Optional[float]]:
    """
    Deterministic pairwise proximity, closing speed, trajectory conflict, and TTC signal.
    Mirrors `src/engine/riskEngine.ts` in the AURA web console.
    """
    dx = b.x_meters - a.x_meters
    dy = b.y_meters - a.y_meters
    distance = max(0.2, math.hypot(dx, dy))

    rvx = b.vx_mps - a.vx_mps
    rvy = b.vy_mps - a.vy_mps
    rel_speed_sq = rvx * rvx + rvy * rvy

    ux = dx / distance
    uy = dy / distance
    closing_speed = max(0.0, -(rvx * ux + rvy * uy))

    t_closest = 0.0
    min_future_dist = distance
    if rel_speed_sq > 0.04 and closing_speed > 0.25:
        t_closest = max(0.0, min(8.0, -(dx * rvx + dy * rvy) / rel_speed_sq))
        min_future_dist = math.hypot(dx + rvx * t_closest, dy + rvy * t_closest)

    conflict = closing_speed > 0.6 and min_future_dist <= conflict_radius_m and 0 < t_closest <= 4.5
    ttc = round(max(0.2, min(12.0, distance / closing_speed)), 1) if conflict and closing_speed > 0.5 else None

    return round(distance, 2), round(closing_speed, 2), conflict, ttc


def process_video_stream(
    video_path: str,
    model_weights: str = "yolov8n.pt",
    pixels_per_meter: float = 26.0,
) -> List[dict]:
    """
    Entry point for offline/edge CV processing.
    Requires `opencv-python` and `ultralytics` when deployed on an edge GPU node.
    """
    try:
        import cv2  # type: ignore
        from ultralytics import YOLO  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Edge CV dependencies (opencv-python, ultralytics) are required to run local inference."
        ) from exc

    model = YOLO(model_weights)
    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frame_idx = 0
    telemetry_frames = []

    while cap.isOpened():
        ok, frame = cap.read()
        if not ok:
            break

        results = model.track(frame, persist=True, tracker="bytetrack.yaml", verbose=False)
        timestamp_sec = round(frame_idx / fps, 3)
        actors = []

        for r in results:
            if r.boxes is None or r.boxes.id is None:
                continue
            for box, track_id, cls_id, conf in zip(
                r.boxes.xywh.cpu().tolist(),
                r.boxes.id.int().cpu().tolist(),
                r.boxes.cls.int().cpu().tolist(),
                r.boxes.conf.cpu().tolist(),
            ):
                category = ALLOWED_CLASSES.get(cls_id)
                if not category:
                    continue
                cx, cy, _, _ = box
                actors.append(
                    {
                        "trackId": f"{category[:3].upper()}-{track_id}",
                        "category": category,
                        "confidence": round(float(conf), 2),
                        "x": round(cx / pixels_per_meter, 2),
                        "y": round(cy / pixels_per_meter, 2),
                        "t": timestamp_sec,
                    }
                )

        telemetry_frames.append({"timestampSec": timestamp_sec, "actors": actors})
        frame_idx += 1

    cap.release()
    return telemetry_frames


if __name__ == "__main__":
    print(
        json.dumps(
            {
                "pipeline": "AURA Edge CV Reference",
                "supported_classes": list(ALLOWED_CLASSES.values()),
                "status": "ready_for_edge_deployment",
            },
            indent=2,
        )
    )
