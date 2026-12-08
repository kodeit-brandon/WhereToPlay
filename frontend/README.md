# WhereToPlay 프론트엔드

## 처음 실행하기

```bash
cd frontend
npm ci
cp .env.example .env.local   # 값을 채운다 (아래 참고)
npm start                    # http://localhost:3000
```

백엔드(`backend/`)가 `http://localhost:5001`에서 실행 중이어야 한다. 주소가 다르면 `.env.local`에 `REACT_APP_API_BASE`를 넣는다.

## 카카오맵 키 설정

지도 탐색, 장소 위치 선택, 동네 검색은 카카오맵 JavaScript SDK를 쓴다. 키가 없어도 앱은 뜨지만 지도 영역에 설정 안내가 나온다.

1. [카카오 개발자 콘솔](https://developers.kakao.com) → 내 애플리케이션 → 앱 키에서 **JavaScript 키**를 복사한다.
2. 앱 설정 → 플랫폼 → **Web 사이트 도메인**에 사용할 주소만 등록한다 (개발: `http://localhost:3000`, 운영: 실제 서비스 도메인).
3. `frontend/.env.local`에 `REACT_APP_KAKAO_MAP_KEY=복사한키`를 넣고 `npm start`를 다시 실행한다.

주의할 점:

- **실제 키는 `.env.local`에만 넣는다.** `.env.example`은 git에 올라가고 저장소가 공개다. 예시 파일에 키가 들어가면 `src/envExample.test.js`가 실패한다.
- JavaScript 키는 빌드된 `index.html`에 그대로 들어가 브라우저에서 보인다. 숨길 수 없으므로 **도메인 제한이 사실상 유일한 보호 수단**이다.
- 키가 한 번이라도 공개된 적이 있으면 콘솔에서 도메인을 제한하거나 키를 재발급한다. 파일에서 지워도 git 기록에는 남는다.

## 테스트

```bash
CI=true npm test -- --watchAll=false
```

---

# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)
