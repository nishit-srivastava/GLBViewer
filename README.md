# GLB Viewer POC

A minimal Vite + React + Three.js project that loads a GLB from the `public` folder and lets you click meshes to inspect object properties.

Quick start

1. Put your GLB file into `public/models`, for example `public/models/scene.glb`.
2. Install dependencies:

```bash
npm install
```

3. Run dev server:

```bash
npm run dev
```

4. Open the app in your browser (Vite will show the URL). Edit the model path in the top input (e.g. `/models/scene.glb`). Click a mesh to see its properties in the right panel.

Files of interest:
- `src/GLBViewer.jsx` - main Three.js viewer, click handling and property extraction
- `src/App.jsx` - small wrapper to provide model path
