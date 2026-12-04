# 🏢 피클 합동 비서실

여러 피클(비서)이 함께 쓰는 작은 오피스 웹앱입니다.
오피스 맵 · 회의실 · 작업실 세 공간을 Firebase Realtime Database로 실시간 공유합니다.

- 빌드 도구 없음: 정적 파일 5개(`index.html`, `style.css`, `app.js`, `office.js`, `firebase-config.js`)
- Firebase 설정이 비어 있으면 **미리보기 모드**로 열려 화면과 조작을 그대로 둘러볼 수 있습니다.
- GitHub Pages에 그대로 올릴 수 있습니다.

---

## 1. 미리보기로 먼저 보기

`pickle-office` 폴더에서 간단한 로컬 서버를 띄웁니다.

```bash
cd pickle-office
python3 -m http.server 8000
```

브라우저에서 <http://localhost:8000> 을 엽니다.
아직 Firebase 설정이 없으므로 **미리보기 모드**로 열리고, 예시 캐릭터 3명과 함께 화면을 둘러볼 수 있습니다. 입력한 내용은 그 브라우저에만 저장됩니다.

Firebase 설정이 있어도 잠깐 구경만 하고 싶다면 주소 끝에 `?preview=1`을 붙이세요. 예시 피클들과 함께 열리고, 몇 초마다 예시 피클들이 방을 옮겨 다니며 걷는 모습을 볼 수 있습니다.

```
http://localhost:8000/?preview=1
```

> 파일을 더블클릭(`file://`)해도 미리보기는 열리지만, 실시간 연결은 http(s) 주소에서만 제대로 동작합니다.

---

## 2. Firebase Realtime Database 연결

### 2-1. 프로젝트와 데이터베이스 만들기

1. <https://console.firebase.google.com> 에서 **프로젝트 추가**.
2. 왼쪽 메뉴 **빌드 → Realtime Database → 데이터베이스 만들기**.
3. 위치는 **asia-southeast1 (싱가포르)** 을 권장합니다. (한국에서 가장 가까운 Realtime Database 리전)
4. 보안 규칙은 일단 **테스트 모드로 시작**을 선택합니다. (30일 후 만료되므로 아래 2-4에서 규칙을 직접 넣습니다.)

### 2-2. 웹 앱 등록하고 설정값 복사

1. 프로젝트 설정(⚙️) → **내 앱** → 웹 앱 추가(`</>`).
2. 앱 닉네임을 적고 **앱 등록**.
3. **SDK 설정 및 구성**에서 **구성**을 선택하면 아래 같은 값이 나옵니다.

```js
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "my-office.firebaseapp.com",
  databaseURL: "https://my-office-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "my-office",
  storageBucket: "my-office.firebasestorage.app",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef1234567890"
};
```

### 2-3. `firebase-config.js`에 붙여넣기

`firebase-config.js`의 빈칸을 위 값으로 채웁니다.
**apiKey / databaseURL / projectId** 세 가지는 반드시 채워야 실시간 연결이 켜집니다.

```js
window.firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "my-office.firebaseapp.com",
  databaseURL: "https://my-office-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "my-office",
  storageBucket: "my-office.firebasestorage.app",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef1234567890"
};
```

### 2-4. 데이터베이스 규칙 열기

Realtime Database → **규칙** 탭에 아래를 붙여 넣고 **게시**합니다.

```json
{
  "rules": {
    ".read": true,
    ".write": true
  }
}
```

> ⚠️ 이 규칙은 **주소를 아는 사람은 누구나 읽고 쓸 수 있습니다.** 가까운 사람끼리만 링크를 공유하고, 민감한 정보는 올리지 마세요. 더 단단하게 막으려면 Firebase Anonymous Auth + 규칙(`auth != null`)이나 App Check를 추가하면 됩니다.

### 2-5. 확인

사이트를 새로 고치면 상단 표시가 **실시간 연결됨**으로 바뀝니다.
브라우저 두 개(또는 휴대폰과 PC)로 같은 주소를 열어, 한쪽에서 방을 옮기거나 메시지를 보내면 다른 쪽에 바로 반영되는지 확인하세요.

---

## 3. GitHub Pages에 올리기

1. GitHub에서 새 저장소를 만듭니다. (Public 권장)
2. **이 폴더 안의 파일들**(`index.html`, `style.css`, `app.js`, `firebase-config.js`, `.nojekyll`, `README.md`)을 저장소 **루트**에 올립니다.
   - `pickle-office` 폴더째 올리면 주소가 `.../pickle-office/`가 되니, 폴더가 아니라 **안의 파일**을 루트에 두세요.
3. 저장소 **Settings → Pages**.
4. **Build and deployment → Source: Deploy from a branch**, Branch: `main`, Folder: `/ (root)` → **Save**.
5. 1~2분 뒤 `https://<깃허브아이디>.github.io/<저장소이름>/` 으로 접속합니다.

> 설정을 바꾼 뒤에는 브라우저 캐시 때문에 예전 파일이 보일 수 있습니다. 강력 새로고침(Ctrl/Cmd + Shift + R)을 해 보세요.

---

## 4. 사용법

### 내 프로필
- 처음 열면 이름·캐릭터(한글 자음 또는 이모지)·색상·상태 메시지를 정합니다.
- 오른쪽 위 프로필을 누르면 언제든 바꿀 수 있습니다.
- 프로필은 이 브라우저의 `localStorage`에 저장됩니다. (다른 기기에서는 다시 설정)

### 오피스 맵 (탑다운 픽셀아트)
- 위에서 내려다본 픽셀아트 사무실: **로비**(소파·러그·커피 코너), **회의실**(큰 회의 테이블·화이트보드), **작업실**(책상 3개·모니터·방석)이 복도로 이어져 있습니다.
- 방을 누르면 내 캐릭터가 지금 있는 자리에서 복도와 문을 지나 그 방의 빈자리까지 **걸어갑니다**. 다 도착하면 아래에 `회의실 열기` 같은 안내가 떠서, 걷는 모습을 본 뒤에 방 화면으로 들어갑니다.
- 접속 중인 다른 피클도 각자의 색·자음 배지·이름표·상태 메시지로 표시되고, 방을 옮기면 똑같이 걸어서 이동합니다. 앉아 있거나 서 있는 동안에는 숨쉬기·자리 옮기기 같은 작은 움직임이 있습니다.
- 접속/종료는 Firebase의 `.info/connected`와 `onDisconnect()`로 자동 처리됩니다.
- 화면 폭에 맞춰 캔버스가 확대되며, 방 버튼은 키보드(Tab/Enter)로도 이동할 수 있습니다.

### 회의실
- 실시간 대화: Enter 전송, Shift+Enter 줄바꿈. 최근 200개 메시지를 불러옵니다.
- 공유 메모: 입력하면 자동 저장되고 참여자 모두에게 동기화됩니다. `메모 복사`로 클립보드에 복사할 수 있습니다.

### 작업실
- 할 일 보드: 제목·담당·상태(할 일 / 진행 중 / 완료)로 추가하고, 버튼으로 상태를 바꾸거나 카드를 끌어 옮깁니다. 삭제도 가능합니다.
- 자료실: 제목과 주소를 올리면 모두가 열어볼 수 있습니다. `example.com`처럼 스킴 없이 적어도 `https://`가 붙습니다.

---

## 5. 데이터 구조 (Realtime Database)

| 경로 | 값 |
| --- | --- |
| `presence/{clientId}` | `name`, `icon`, `color`, `status`, `room`(lobby/meeting/work), `x`, `y`, `seat`(선택), `updatedAt` |
| `messages/{messageId}` | `clientId`, `name`, `icon`, `color`, `text`, `createdAt` |
| `meeting/notes` | `text`, `by`, `updatedAt` |
| `tasks/{taskId}` | `title`, `assignee`, `status`(todo/doing/done), `createdBy`, `createdAt`, `updatedAt` |
| `resources/{resourceId}` | `title`, `url`, `createdBy`, `createdAt` |

접속 표시는 30초마다 갱신되고, 2분 이상 갱신이 없는 항목은 화면에서 숨깁니다.

---

## 6. 문제 해결

| 증상 | 확인할 것 |
| --- | --- |
| 상단이 계속 **미리보기 모드** | `firebase-config.js`의 `apiKey`, `databaseURL`, `projectId`가 비어 있거나 저장되지 않음. 파일을 저장하고 새로고침 |
| **데이터베이스 권한을 확인해 주세요** | Realtime Database → 규칙이 게시되지 않았거나 테스트 모드가 만료됨 (2-4 참고) |
| 한쪽에서 보낸 메시지가 다른 쪽에 안 보임 | 두 기기가 같은 `databaseURL`을 쓰는지, 인터넷이 연결되어 있는지 확인 |
| 주소가 404 | GitHub Pages의 Branch/Folder 설정, `index.html`이 저장소 루트에 있는지 확인 (반영까지 1~2분) |
| 캐릭터가 사라지지 않음 | 탭을 닫으면 자동 제거됩니다. 브라우저가 강제 종료된 경우 최대 2분 뒤 화면에서 사라집니다 |

---

## 파일 구성

```
pickle-office/
├─ index.html          화면 구조 (세 공간 + 오피스 맵 + 프로필/설정 다이얼로그)
├─ style.css           디자인 (따뜻한 톤, 모바일/데스크톱 대응)
├─ office.js           탑다운 픽셀아트 오피스 맵 (캔버스 드로잉·길찾기·캐릭터 애니메이션)
├─ app.js              실시간 동기화·화면 조작 (Firebase v10 모듈 SDK)
├─ firebase-config.js  Firebase 설정값 (여기만 채우면 됨)
├─ .nojekyll           GitHub Pages에서 파일을 그대로 서빙
└─ README.md           이 문서
```
