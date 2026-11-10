# Bundled model: MediaPipe Face Landmarker

| | |
|---|---|
| File | `face_landmarker.task` (3,758,596 bytes) |
| SHA-256 | `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` |
| Source | https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task |
| Version | float16, release `1` (published 2023-05-03, per the server's Last-Modified header) |
| Publisher | Google (MediaPipe) |
| License | Apache License 2.0 (copy in `LICENSE-Apache-2.0.txt`) |
| Used with | `@mediapipe/tasks-vision` 1.2.2 (Apache-2.0) |

## License verification
The file is a zip of three models. Google's published model cards for each state "LICENSED UNDER Apache License, Version 2.0":

- `face_detector.tflite`: MediaPipe BlazeFace Model Card (Short Range)
- `face_landmarks_detector.tflite` (+ `geometry_pipeline_metadata_landmarks.binarypb`): Model Card MediaPipe Face Mesh V2
- `face_blendshapes.tflite`: Model Card Blendshape V2

Cards are linked from https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker. Apache 2.0 permits redistribution provided the license text is included, which is why `LICENSE-Apache-2.0.txt` ships alongside the model. The model file is unmodified.

Note: the docs page itself says only that its text is CC BY 4.0 and code samples Apache 2.0; the licensing evidence for the model is the model cards above.

## Use and limits
Used only to estimate head orientation locally in the browser. Nothing is uploaded. The model cards describe fairness and accuracy limits (lighting, skin tone, pose); these are part of why head-pose accuracy needs physical-camera validation.
