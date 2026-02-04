import React, { useState } from 'react'
import GLBViewer from './GLBViewer'

export default function App() {
  const [path, setPath] = useState('/models/01_SA.glb')

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <label>Model path (public): </label>
          <input value={path} onChange={(e) => setPath(e.target.value)} />
          <button onClick={() => setPath(path)}>Load</button>
        </div>
        <div className="hint">Place GLB files in the <strong>public/models</strong> folder.</div>
      </header>
      <main className="main">
        <GLBViewer modelPath={path} />
      </main>
    </div>
  )
}
