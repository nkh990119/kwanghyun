# 사용한 오픈소스

- 글자 검출·한국어 인식 모델: PaddleOCR `PP-OCRv6_det_small`, `korean_PP-OCRv5_rec_mobile` (Apache-2.0). RapidOCR v3.10.0 ONNX 변환본을 수정 없이 사용.
- 실행 엔진: ONNX Runtime Web 1.31.1 (MIT, Microsoft)
- 띄어쓰기 모델: QuickSpacer model3 (MIT, ParkSangJun). 가중치를 8비트로 압축해 사용.

`ocr-worker.js`는 `src/` 폴더의 코드를 esbuild로 묶은 파일입니다.
