import { defineConfig } from "cf/config";

// 정적 파일(dist 폴더)만 내보내는 설정. 올리기: npm run deploy
export default defineConfig({
  worker: {
    name: "rolling-marble-journey",
    compatibilityDate: "2026-12-26",
    // 이 주소로만 열린다. workers.dev 주소와 미리보기 주소는 끈다.
    domains: ["marble.ilhae.ai"],
    workersDev: false,
    previewUrls: false,
  },
});
