// Firebase 웹 설정 (공개되는 값입니다. 실제 보호는 데이터베이스 규칙이 합니다)
const firebaseConfig = {
  apiKey: "AIzaSyBDKgyQkzcFnuNllg2P3AyPcFpGEejBfPo",
  authDomain: "saebit-haram.firebaseapp.com",
  databaseURL: "https://saebit-haram-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "saebit-haram",
  storageBucket: "saebit-haram.firebasestorage.app",
  messagingSenderId: "956363548106",
  appId: "1:956363548106:web:cfcf876aef70c9ac0a9b33"
};

// 버저를 누른 사람이 정답을 입력할 수 있는 시간(초)
const ANSWER_SECONDS = 15;
