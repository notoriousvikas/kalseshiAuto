// Mutable high-frequency input state read directly inside useFrame/useBeforePhysicsStep
// to avoid React re-renders on every key press.

export interface ControlInputs {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  jump: boolean;
  crouch: boolean;
  nitro: boolean;
  horn: boolean;
  interact: boolean;
  hazards: boolean;
  recover: boolean;
  cameraOrbitDeltaX: number;
  cameraOrbitDeltaY: number;
  cameraZoomDelta: number;
}

export const inputState: ControlInputs = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  jump: false,
  crouch: false,
  nitro: false,
  horn: false,
  interact: false,
  hazards: false,
  recover: false,
  cameraOrbitDeltaX: 0,
  cameraOrbitDeltaY: 0,
  cameraZoomDelta: 0,
};

const PREVENT_SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  " ",
]);

export function attachKeyboardListeners(callbacks: {
  onTogglePause: () => void;
  onToggleMap: () => void;
  onToggleVehicle: () => void;
  onToggleAiDebug: () => void;
  onToggleDevTelemetry: () => void;
  onCycleCamera: () => void;
  onHornStart: () => void;
  onHornEnd: () => void;
  onInteract: () => void;
  isGameplayActive: () => boolean;
}): () => void {
  const handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    if (PREVENT_SCROLL_KEYS.has(e.code) || PREVENT_SCROLL_KEYS.has(e.key)) {
      e.preventDefault();
    }

    if (e.code === "Escape") {
      callbacks.onTogglePause();
      return;
    }

    if (!callbacks.isGameplayActive()) return;

    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        inputState.forward = true;
        break;
      case "KeyS":
      case "ArrowDown":
        inputState.backward = true;
        break;
      case "KeyA":
      case "ArrowLeft":
        inputState.left = true;
        break;
      case "KeyD":
      case "ArrowRight":
        inputState.right = true;
        break;
      case "Space":
        inputState.handbrake = true;
        inputState.jump = true;
        break;
      case "ControlLeft":
      case "ControlRight":
        inputState.crouch = true;
        break;
      case "ShiftLeft":
      case "ShiftRight":
        inputState.nitro = true;
        break;
      case "KeyH":
        if (!inputState.horn) {
          inputState.horn = true;
          callbacks.onHornStart();
        }
        break;
      case "KeyC":
        if (!e.repeat) {
          callbacks.onCycleCamera();
        }
        break;
      case "KeyE":
        if (!e.repeat) {
          inputState.interact = true;
          callbacks.onInteract();
        }
        break;
      case "KeyJ":
        if (!e.repeat) {
          inputState.hazards = !inputState.hazards;
        }
        break;
      case "KeyR":
        if (!e.repeat) {
          inputState.recover = true;
        }
        break;
      case "KeyM":
        if (!e.repeat) {
          callbacks.onToggleMap();
        }
        break;
      case "KeyF":
        if (!e.repeat) {
          callbacks.onToggleVehicle();
        }
        break;
      case "F3":
        e.preventDefault();
        if (!e.repeat) {
          callbacks.onToggleAiDebug();
        }
        break;
      case "F4":
        e.preventDefault();
        if (!e.repeat) {
          callbacks.onToggleDevTelemetry();
        }
        break;
    }
  };

  const handleKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        inputState.forward = false;
        break;
      case "KeyS":
      case "ArrowDown":
        inputState.backward = false;
        break;
      case "KeyA":
      case "ArrowLeft":
        inputState.left = false;
        break;
      case "KeyD":
      case "ArrowRight":
        inputState.right = false;
        break;
      case "Space":
        inputState.handbrake = false;
        inputState.jump = false;
        break;
      case "ControlLeft":
      case "ControlRight":
        inputState.crouch = false;
        break;
      case "ShiftLeft":
      case "ShiftRight":
        inputState.nitro = false;
        break;
      case "KeyH":
        inputState.horn = false;
        callbacks.onHornEnd();
        break;
      case "KeyE":
        inputState.interact = false;
        break;
    }
  };

  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const handlePointerDown = (e: PointerEvent) => {
    if (!callbacks.isGameplayActive()) return;
    if (e.target instanceof HTMLElement && e.target.tagName !== "CANVAS") return;
    if (e.button === 0 || e.button === 2) {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (!callbacks.isGameplayActive()) return;
    if (document.pointerLockElement) {
      inputState.cameraOrbitDeltaX += e.movementX;
      inputState.cameraOrbitDeltaY += e.movementY;
      return;
    }
    if (!isDragging) return;
    inputState.cameraOrbitDeltaX += e.clientX - lastPointerX;
    inputState.cameraOrbitDeltaY += e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  };

  const handlePointerUp = () => {
    isDragging = false;
  };

  const handleContextMenu = (e: MouseEvent) => {
    if (!callbacks.isGameplayActive()) return;
    if (e.target instanceof HTMLElement && e.target.tagName === "CANVAS") {
      e.preventDefault();
    }
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      isDragging = false;
      resetInputs();
      callbacks.onHornEnd();
    }
  };

  const handleWheel = (e: WheelEvent) => {
    if (!callbacks.isGameplayActive()) return;
    if (e.target instanceof HTMLElement && e.target.tagName !== "CANVAS") return;
    inputState.cameraZoomDelta += Math.sign(e.deltaY) * 0.55;
  };

  const handleBlur = () => {
    isDragging = false;
    resetInputs();
    callbacks.onHornEnd();
  };

  window.addEventListener("keydown", handleKeyDown, { passive: false });
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);
  window.addEventListener("contextmenu", handleContextMenu);
  window.addEventListener("wheel", handleWheel, { passive: true });
  window.addEventListener("blur", handleBlur);
  document.addEventListener("visibilitychange", handleVisibilityChange);

  return () => {
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("keyup", handleKeyUp);
    window.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
    window.removeEventListener("contextmenu", handleContextMenu);
    window.removeEventListener("wheel", handleWheel);
    window.removeEventListener("blur", handleBlur);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    resetInputs();
  };
}

export function resetInputs(): void {
  inputState.forward = false;
  inputState.backward = false;
  inputState.left = false;
  inputState.right = false;
  inputState.handbrake = false;
  inputState.jump = false;
  inputState.crouch = false;
  inputState.nitro = false;
  inputState.horn = false;
  inputState.interact = false;
  inputState.cameraOrbitDeltaX = 0;
  inputState.cameraOrbitDeltaY = 0;
  inputState.cameraZoomDelta = 0;
}
