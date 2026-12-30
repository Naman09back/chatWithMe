import { defineConfig } from "vite";
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "avatars", test: /node_modules[\\/]@dicebear/ }],
        },
      },
    },
  },
});
