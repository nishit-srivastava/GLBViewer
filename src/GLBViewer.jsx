import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'

export default function GLBViewer({ modelPath }) {
  const mountRef = useRef(null)
  const sceneRef = useRef(null)
  const rendererRef = useRef(null)
  const cameraRef = useRef(null)
  const controlsRef = useRef(null)
  const selectedRef = useRef(null)
  const origMaterialRef = useRef(null)
  const [selectedInfo, setSelectedInfo] = useState(null)

  useEffect(() => {
    const mount = mountRef.current
    const scene = new THREE.Scene()
    // use white background so models don't appear black against dark canvas
    scene.background = new THREE.Color(0xffffff)
    sceneRef.current = scene

    const width = mount.clientWidth
    const height = mount.clientHeight
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000)
    camera.position.set(0, 1.6, 3)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    // ensure the canvas clears to white as well
    renderer.setClearColor(0xffffff, 1)
    renderer.setSize(width, height)
    renderer.setPixelRatio(window.devicePixelRatio)
    mount.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0)
    hemi.position.set(0, 20, 0)
    scene.add(hemi)

    const dir = new THREE.DirectionalLight(0xffffff, 0.8)
    dir.position.set(3, 10, 10)
    scene.add(dir)

    const controls = new OrbitControls(camera, renderer.domElement)
    controlsRef.current = controls

    const grid = new THREE.GridHelper(10, 10, 0x999999, 0xcccccc)
    scene.add(grid)

    const clock = new THREE.Clock()
    let reqId
    function animate() {
      reqId = requestAnimationFrame(animate)
      const delta = clock.getDelta()
      controls.update(delta)
      renderer.render(scene, camera)
    }
    animate()

    function onResize() {
      const w = mount.clientWidth
      const h = mount.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelAnimationFrame(reqId)
      window.removeEventListener('resize', onResize)
      controls.dispose()
      renderer.dispose()
      mount.removeChild(renderer.domElement)
    }
  }, [])

  useEffect(() => {
    // load model when modelPath changes
    const loader = new GLTFLoader()
    const scene = sceneRef.current
    if (!scene) return

    // remove previous model
    const prev = scene.getObjectByName('loadedModel')
    if (prev) {
      scene.remove(prev)
    }

    loader.load(
      modelPath,
      (gltf) => {
        const group = gltf.scene || gltf.scenes[0]
        group.name = 'loadedModel'
        // center and scale to fit
        const box = new THREE.Box3().setFromObject(group)
        const size = box.getSize(new THREE.Vector3())
        const maxDim = Math.max(size.x, size.y, size.z)

        // compute center before applying scale
        const center = new THREE.Vector3()
        box.getCenter(center)

        // scale so largest side ~ 1.5 units
        const scale = maxDim > 0 ? 1.5 / maxDim : 1
        group.scale.setScalar(scale)

        // position must account for scale: move by -center * scale
        group.position.copy(center).multiplyScalar(-scale)

        scene.add(group)

        // Merge any glTF JSON 'extras' into Three.js object.userData so
        // exporter-specific user properties (e.g. from Revit/3ds Max) are available.
        try {
          const json = gltf.parser && gltf.parser.json
          if (json && Array.isArray(json.nodes)) {
            const nodes = json.nodes
            // helper: find descendant by node name (best-effort)
            const findByName = (name) => {
              if (!name) return null
              let found = null
              group.traverse((o) => {
                if (!found && o.name === name) found = o
              })
              return found
            }

            nodes.forEach((node) => {
              if (node.extras) {
                // try match by node.name
                let obj = findByName(node.name)
                // fallback: some exporters put extras on meshes; try matching mesh by index
                if (!obj && typeof node.mesh === 'number') {
                  group.traverse((o) => {
                    if (!obj && o.isMesh && o.userData && o.userData.gltfMeshIndex === node.mesh) obj = o
                  })
                }
                if (obj) {
                  obj.userData = Object.assign({}, obj.userData || {}, node.extras)
                }
              }
            })
          }
        } catch (e) {
          // non-fatal
          console.warn('Could not merge glTF extras', e)
        }

        // frame camera and controls on model
        const controls = controlsRef.current
        const camera = cameraRef.current
        if (controls) {
          controls.target.set(0, 0, 0)
          controls.update()
        }
        if (camera) {
          const distance = Math.max(size.x, size.y, size.z) * scale * 2.5 || 3
          camera.position.set(distance * 0.15, distance * 0.6, distance)
          camera.lookAt(0, 0, 0)
        }
      },
      undefined,
      (err) => {
        console.error('GLTF load error', err)
      }
    )
  }, [modelPath])

  useEffect(() => {
    const mount = mountRef.current
    const renderer = rendererRef.current
    const camera = cameraRef.current
    const scene = sceneRef.current
    if (!mount || !renderer || !camera || !scene) return

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()

    function onClick(event) {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const intersects = raycaster.intersectObjects(scene.children, true)

      // find first meaningful mesh hit (ignore helpers, lights, etc.)
      for (let i = 0; i < intersects.length; i++) {
        let hit = intersects[i].object
        let target = hit
        while (target && !target.isMesh) target = target.parent
        if (!target) continue
        // skip invisible or helper-like objects
        if (!target.visible) continue
        // we only select meshes that have materials (real geometry)
        if (target.material) {
          selectObject(target)
          break
        }
      }
    }

    function selectObject(obj) {
      if (selectedRef.current && origMaterialRef.current) {
        // restore previous
        try {
          selectedRef.current.material = origMaterialRef.current
        } catch (e) {}
        origMaterialRef.current = null
        selectedRef.current = null
      }

      // walk up to the first Mesh if needed
      let target = obj
      while (target && !(target.isMesh)) {
        target = target.parent
      }
      if (!target) return

      // save original material and set emissive/hilite
      if (target.material) {
        origMaterialRef.current = target.material
        try {
          const newMat = target.material.clone()
          if ('emissive' in newMat) newMat.emissive = new THREE.Color(0x3333ff)
          target.material = newMat
        } catch (e) {}
      }
      selectedRef.current = target

      // collect properties
      const info = getObjectInfo(target)
      setSelectedInfo(info)
    }

    function getObjectInfo(obj) {
      const position = obj.position ? obj.position.toArray() : null
      const rotation = obj.rotation ? [obj.rotation.x, obj.rotation.y, obj.rotation.z] : null
      const scale = obj.scale ? obj.scale.toArray() : null

      // world position
      const worldPos = new THREE.Vector3()
      obj.getWorldPosition(worldPos)

      // world bounding box and size
      const worldBox = new THREE.Box3().setFromObject(obj)
      const worldSize = worldBox.getSize(new THREE.Vector3())

      const geom = obj.geometry
      const geometryInfo = geom
        ? {
            type: geom.type,
            vertexCount: geom.attributes && geom.attributes.position ? geom.attributes.position.count : 0,
            boundingBox: geom.boundingBox ? { min: geom.boundingBox.min.toArray(), max: geom.boundingBox.max.toArray() } : null
          }
        : null

      const material = obj.material
      const materialInfo = material
        ? Array.isArray(material)
          ? material.map((m) => ({ type: m.type, name: m.name || '', color: m.color ? m.color.getHexString() : null, roughness: m.roughness, metalness: m.metalness, map: !!m.map }))
          : { type: material.type, name: material.name || '', color: material.color ? material.color.getHexString() : null, roughness: material.roughness, metalness: material.metalness, map: !!material.map }
        : null

      // build ancestry path
      const path = []
      let p = obj
      while (p) {
        path.unshift(p.name || p.type)
        p = p.parent
      }

      return {
        name: obj.name || '(unnamed)',
        uuid: obj.uuid,
        type: obj.type,
        position,
        rotation,
        scale,
        worldPosition: worldPos.toArray(),
        worldBoundingSize: worldSize.toArray(),
        geometry: geometryInfo,
        material: materialInfo,
        visible: obj.visible,
        castShadow: !!obj.castShadow,
        receiveShadow: !!obj.receiveShadow,
        userData: obj.userData || null,
        path: path.join(' / ')
      }
    }

    mount.addEventListener('click', onClick)
    return () => {
      mount.removeEventListener('click', onClick)
    }
  }, [])

  return (
    <div className="viewer-wrap">
      <div ref={mountRef} className="viewer-canvas" />
      <aside className="props-panel">
        <h3>Selected Object</h3>
        {selectedInfo ? (
          <div className="props">
            <div><strong>Name:</strong> {selectedInfo.name}</div>
            <div><strong>UUID:</strong> {selectedInfo.uuid}</div>
            <div><strong>Type:</strong> {selectedInfo.type}</div>
            <div><strong>Position:</strong> {selectedInfo.position && selectedInfo.position.map((n)=>n.toFixed(3)).join(', ')}</div>
            <div><strong>Rotation:</strong> {selectedInfo.rotation && selectedInfo.rotation.map((n)=>n.toFixed(3)).join(', ')}</div>
            <div><strong>Scale:</strong> {selectedInfo.scale && selectedInfo.scale.map((n)=>n.toFixed(3)).join(', ')}</div>
            {selectedInfo.geometry && (
              <div><strong>Geometry:</strong> {selectedInfo.geometry.type} ({selectedInfo.geometry.vertexCount} vertices)</div>
            )}
            {selectedInfo.material && (
              <div><strong>Material:</strong> {JSON.stringify(selectedInfo.material)}</div>
            )}
          </div>
        ) : (
          <div className="empty">Click a mesh to inspect its properties</div>
        )}
      </aside>
    </div>
  )
}
