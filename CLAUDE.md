# kwanghyun

GitHub Pages로 그대로 공개되는 정적 웹 앱 모음입니다. 빌드 단계와 테스트가 없고, `master`에 올리면 약 1분 뒤 사이트에 반영됩니다.

## 빠르게 받기

모델 파일(`*.onnx`, `*.wasm`, `spacer.bin`)이 용량의 대부분입니다. 모델을 고치지 않는다면 빼고 받으세요.

```sh
git clone --depth 1 --filter=blob:none --no-checkout https://github.com/nkh990119/kwanghyun
cd kwanghyun
git sparse-checkout set --no-cone '/*' '!*.onnx' '!*.wasm' '!spacer.bin'
git checkout
```

게임을 브라우저에서 사람 인식까지 시험하려면 모델이 필요합니다. `git sparse-checkout disable`로 받습니다.

## 파일을 읽고 찾을 때

- 게임 세 개의 `index.html`에는 한 줄이 최대 3.8MB인 줄이 있습니다. 파일 전체를 출력하지 말고 줄 범위를 정한 뒤 `cut -c1-2000`을 붙이세요.
- 찾을 때도 줄을 자르세요: `grep -n '찾을 말' help-earthlings/index.html | cut -c1-300`
- `song-form-analyzer/ocr-worker.js`는 `src/`를 묶은 결과물입니다. `src/`를 읽으세요. 묶는 스크립트는 저장소에 없습니다.

## 고칠 때

- `help-earthlings`, `haram-journey`, `help-korea`는 코드 대부분이 같습니다. 공통 기능을 고치면 세 곳 모두 고치세요.
- 열어 둔 화면까지 바로 새 버전으로 바꾸려면 게임의 `BUILD` 값과 `version.txt`를 같은 값으로 함께 올리세요. 하나만 바꾸지 마세요.
- `help-earthlings`의 모델 파일은 다른 두 게임도 씁니다. 옮기거나 이름을 바꾸지 마세요.
