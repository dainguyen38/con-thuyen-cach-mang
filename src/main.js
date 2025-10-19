import * as THREE from "three";
import "./style.scss";
import {
  DRACOLoader,
  GLTFLoader,
  OrbitControls,
} from "three/examples/jsm/Addons.js";
import { Water } from "three/addons/objects/Water.js";
import { Sky } from "three/addons/objects/Sky.js";

const canvas = document.getElementById("experience-canvas");
const sizes = {
  width: window.innerWidth,
  height: window.innerHeight,
};

//Loader
const loadingManager = new THREE.LoadingManager();
const textureLoader = new THREE.TextureLoader(loadingManager);
const cubeTextureLoader = new THREE.CubeTextureLoader(loadingManager);
//Model Loader
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("/draco/");

const loader = new GLTFLoader(loadingManager);
loader.setDRACOLoader(dracoLoader);

//Scene setup
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
camera.position.set(80, 60, 250); // Zoomed out much further for wider view

const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;
// Enable shadows
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; // Soft shadows

// Add Sky
const sky = new Sky();
sky.scale.setScalar(10000);
scene.add(sky);

const skyUniforms = sky.material.uniforms;
skyUniforms["turbidity"].value = 10;
skyUniforms["rayleigh"].value = 2;
skyUniforms["mieCoefficient"].value = 0.005;
skyUniforms["mieDirectionalG"].value = 0.8;

const parameters = {
  elevation: 2,
  azimuth: 180,
};

const pmremGenerator = new THREE.PMREMGenerator(renderer);
let sceneEnv; // Store the environment texture

const sun = new THREE.Vector3();

function updateSun() {
  const phi = THREE.MathUtils.degToRad(90 - parameters.elevation);
  const theta = THREE.MathUtils.degToRad(parameters.azimuth);

  sun.setFromSphericalCoords(1, phi, theta);

  sky.material.uniforms["sunPosition"].value.copy(sun);
  water.material.uniforms["sunDirection"].value.copy(sun).normalize();

  // Only generate environment map once, not every frame
  if (!sceneEnv) {
    sceneEnv = pmremGenerator.fromScene(sky).texture;
    scene.environment = sceneEnv;
  }
}

// Add lighting for the 3D model
const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
directionalLight.position.set(100, 100, 50); // Position from sky direction
directionalLight.castShadow = true;

// Configure shadow properties
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
directionalLight.shadow.camera.left = -200;
directionalLight.shadow.camera.right = 200;
directionalLight.shadow.camera.top = 200;
directionalLight.shadow.camera.bottom = -200;
directionalLight.shadow.camera.near = 0.5;
directionalLight.shadow.camera.far = 500;
directionalLight.shadow.bias = -0.0001;

scene.add(directionalLight);

// Add Water
const waterGeometry = new THREE.PlaneGeometry(10000, 10000, 1, 1); // Minimal segments for performance
const water = new Water(waterGeometry, {
  textureWidth: 128, // Further reduced for better performance
  textureHeight: 128, // Further reduced for better performance
  waterNormals: new THREE.TextureLoader().load(
    "https://threejs.org/examples/textures/waternormals.jpg",
    function (texture) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    }
  ),
  sunDirection: new THREE.Vector3(),
  sunColor: 0xffffff,
  waterColor: 0x001e0f,
  distortionScale: 3.7,
  fog: scene.fog !== undefined,
});
water.rotation.x = -Math.PI / 2;
water.receiveShadow = true; // Water receives shadows
scene.add(water);

updateSun();

let boat = null; // Store boat reference for animation
let boatInitialY = 0; // Store the initial Y position

// Load boat textures
const boatBodyTexture = textureLoader.load("/textures/boat_body_diffuse.jpg");
const boatBufferTexture = textureLoader.load(
  "/textures/boat_buffer_diffuse.jpg"
);
const boatRoofTexture = textureLoader.load(
  "/textures/boat_roof_accessory_diffuse.jpg"
);

// Configure texture settings for better quality
[boatBodyTexture, boatBufferTexture, boatRoofTexture].forEach((texture) => {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy(); // Better texture quality at angles
});

loader.load("/models/blender-test.glb", (glb) => {
  console.log("Model loaded:", glb);
  boat = glb.scene;
  scene.add(boat);

  // Apply textures and optimize boat materials with shadows
  boat.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true; // Enable casting shadows
      child.receiveShadow = true; // Enable receiving shadows
      child.frustumCulled = true; // Enable frustum culling

      // Apply textures based on material name
      if (child.material) {
        const materialName = child.material.name
          ? child.material.name.toLowerCase()
          : "";

        // Create a new material with the texture
        if (materialName.includes("body")) {
          child.material.map = boatBodyTexture;
        } else if (materialName.includes("buffer")) {
          child.material.map = boatBufferTexture;
        } else if (
          materialName.includes("roof") ||
          materialName.includes("accessory")
        ) {
          child.material.map = boatRoofTexture;
        }

        // Update material for better shadow rendering
        child.material.needsUpdate = true;
      }

      // Add objects to clickable array
      clickableObjects.push(child);

      // Log object names to help identify clickable objects
      if (child.name) {
        console.log("Found object:", child.name);
      }
    }
  });

  // Optional: Center and scale the model if needed
  const box = new THREE.Box3().setFromObject(boat);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  // Center the model horizontally and position above water
  boat.position.x = -center.x;
  boat.position.y = -20; // Position above water (adjust as needed)
  boat.position.z = -center.z;

  // Store the initial Y position for animation
  boatInitialY = boat.position.y;

  console.log("Model size:", size);
  console.log("Model center:", center);
});

// OrbitControls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;

// Limit camera movement to stay above water
controls.maxPolarAngle = Math.PI / 2 - 0.1; // Prevent camera from going below horizon (water level)
controls.minDistance = 5; // Minimum zoom distance
controls.maxDistance = 200; // Maximum zoom distance

controls.update();

// Raycaster for click detection
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const clickableObjects = []; // Store clickable objects

// Popup elements
const popupModal = document.getElementById("popup-modal");
const popupMessage = document.getElementById("popup-message");
const popupClose = document.querySelector(".popup-close");

// Function to show popup
function showPopup(message) {
  popupMessage.textContent = message;
  popupModal.classList.remove("hidden");
}

// Function to hide popup
function hidePopup() {
  popupModal.classList.add("hidden");
}

// Close popup when clicking the X button
popupClose.addEventListener("click", hidePopup);

// Close popup when clicking outside the content
popupModal.addEventListener("click", (event) => {
  if (event.target === popupModal) {
    hidePopup();
  }
});

// Object click handlers - Define what happens when each object is clicked
const objectClickHandlers = {
  Sign_Triangle: (object) => {
    console.log("Sign_Triangle clicked!");
    console.log("Object details:", object);
  },
  Sign_Triangle_2: (object) => {
    console.log("Sign_Triangle_2 clicked!");
    console.log("Object details:", object);
    showPopup("Hello world");
  },
  // Add more objects here as needed
  // ObjectName: (object) => { /* handler code */ }
};

// Reusable function to handle object clicks
function onObjectClick(event) {
  // Calculate mouse position in normalized device coordinates (-1 to +1)
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  // Update the raycaster with camera and mouse position
  raycaster.setFromCamera(mouse, camera);

  // Check for intersections with clickable objects
  const intersects = raycaster.intersectObjects(clickableObjects, true);

  if (intersects.length > 0) {
    const clickedObject = intersects[0].object;

    // Find the root object name (traverse up to find the named parent)
    let objectName = clickedObject.name;
    let parent = clickedObject.parent;

    // Traverse up the hierarchy to find a named object
    while (parent && !objectName && parent !== scene) {
      objectName = parent.name;
      parent = parent.parent;
    }

    console.log(`Clicked on object: ${objectName || "Unnamed"}`);

    // Check if there's a handler for this object
    if (objectName && objectClickHandlers[objectName]) {
      objectClickHandlers[objectName](clickedObject);
    } else {
      console.log("No handler defined for this object");
    }
  }
}

// Add click event listener
canvas.addEventListener("click", onObjectClick);

// Event listener for window resize
window.addEventListener("resize", () => {
  sizes.width = window.innerWidth;
  sizes.height = window.innerHeight;

  //Update camera
  camera.aspect = sizes.width / sizes.height;
  camera.updateProjectionMatrix();

  //Update renderer
  renderer.setSize(sizes.width, sizes.height);
});

// Smoother animation variables
let targetRotationX = 0;
let targetRotationZ = 0;
let targetPositionY = 0;
const lerpFactor = 0.1; // Smoothing factor (lower = smoother but slower response)

//Render loop
const render = () => {
  const time = performance.now() * 0.001;

  // Animate water
  water.material.uniforms["time"].value = time;

  // Animate boat rocking (if loaded) with smooth interpolation
  if (boat) {
    // Calculate target rotations and position with combined wave patterns
    const wave1 = Math.sin(time * 0.6) * 0.04;
    const wave2 = Math.sin(time * 0.4) * 0.03;
    const wave3 = Math.sin(time * 0.8) * 0.02;

    targetRotationX = wave1 + wave3; // Pitch (forward/backward)
    targetRotationZ = wave2 + wave3; // Roll (side to side)
    targetPositionY =
      boatInitialY + Math.sin(time * 0.5) * 0.25 + Math.sin(time * 0.3) * 0.15;

    // Smooth interpolation for natural motion (eliminates jerkiness)
    boat.rotation.x = THREE.MathUtils.lerp(
      boat.rotation.x,
      targetRotationX,
      lerpFactor
    );
    boat.rotation.z = THREE.MathUtils.lerp(
      boat.rotation.z,
      targetRotationZ,
      lerpFactor
    );
    boat.position.y = THREE.MathUtils.lerp(
      boat.position.y,
      targetPositionY,
      lerpFactor
    );
  }

  controls.update();
  renderer.render(scene, camera);
  window.requestAnimationFrame(render);
};

render();
