# `@neutex/three`

Three.js `WebGPURenderer` TSL materials and a `GLTFLoader` plugin for `NEUTEX_texture_neural`.

Peer range: `three@>=0.187.0 <1.0.0`. Dev/CI pin: `three@0.187.0` and `@types/three@0.187.0`. Import `three/webgpu`, `three/tsl`, and `three/addons/loaders/GLTFLoader.js`.

The decode node is invoked once and cached with `.toVar()` before channels are split onto `colorNode`, `metalnessNode`, `roughnessNode`, `aoNode`, `emissiveNode`, and `normalNode`.
