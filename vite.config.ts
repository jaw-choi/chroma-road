import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// 결과물은 dist/index.html 한 파일. file:// 더블클릭으로 실행돼야 하므로 모든 리소스를 인라인한다.
export default defineConfig({
  base: "./",
  // 회사 리소스팩은 복사하지 않고 원래 폴더에서 직접 import한다(공개 저장소에 올라가지 않게).
  resolve: {
    alias: {
      "@pack": fileURLToPath(
        new URL("./[리소스팩] 넷마블네오-2026 인턴십 AI 활용 테스트 전형/넷마블네오-2026 인턴십 AI 활용 테스트 전형 리소스팩", import.meta.url),
      ),
    },
  },
  assetsInclude: ["**/*.glb"],
  plugins: [viteSingleFile()],
  build: { target: "es2022" },
});
