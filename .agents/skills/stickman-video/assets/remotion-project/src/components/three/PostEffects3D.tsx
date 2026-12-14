import React, { useEffect, useLayoutEffect, useMemo } from "react";
import { Bloom, DepthOfField, EffectComposer, Vignette } from "@react-three/postprocessing";
import { BlendFunction, Effect } from "postprocessing";
import * as THREE from "three";
import type { PostFxConfig } from "../../types/scene";

const RADIAL_BLUR_FRAGMENT = /* glsl */ `
uniform float uStrength;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (uStrength <= 0.0005) {
    outputColor = inputColor;
    return;
  }
  vec2 dir = uv - vec2(0.5);
  float dist = length(dir);
  vec2 stepVec = dir * (uStrength * 0.032 * smoothstep(0.08, 0.85, dist));
  vec4 acc = inputColor;
  for (int i = 1; i <= 7; i++) {
    float fi = float(i) / 7.0;
    acc += texture2D(inputBuffer, clamp(uv - stepVec * fi, vec2(0.001), vec2(0.999)));
  }
  outputColor = acc / 8.0;
}
`;

class RadialBlurEffectImpl extends Effect {
  constructor(strength = 0) {
    super("RadialBlurEffect", RADIAL_BLUR_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([["uStrength", new THREE.Uniform(strength)]]),
    });
  }

  setStrength(value: number) {
    const u = this.uniforms.get("uStrength");
    if (u) u.value = value;
  }
}

interface PostEffects3DProps {
  config?: PostFxConfig;
  radialBlurStrength?: number;
  /**
   * RULE.md #22 Motion Blur Guard:
   * Set `allowRadialBlur={false}` (or pass a non-FPV `shotPreset`) to guarantee 0% radial/pan blur
   * on pans, trucks, tilts, orbits, and push-ins. Only `fpv_hyper_flythrough` permits radial speed blur.
   */
  allowRadialBlur?: boolean;
  shotPreset?: string;
  vignetteDarkness?: number;
  /** Pass #6 V1 Forensic Upgrade (GAP-0003, GAP-0021): Optical Bokeh DOF + Dynamic Rack Focus */
  dofFocusDistance?: number;
  dofFocusRange?: number;
  dofBokehScale?: number;
}

/**
 * Deterministic WebGL post-processing layer (Bloom + Optical Bokeh DOF + guarded Radial Speed Blur + Vignette).
 * Uses multisampling={0} for rock-solid ANGLE/headless Chrome stability on Intel UHD / Windows.
 */
export const PostEffects3D: React.FC<PostEffects3DProps> = ({
  config,
  radialBlurStrength = 0,
  allowRadialBlur,
  shotPreset,
  vignetteDarkness = 0.36,
  dofFocusDistance,
  dofFocusRange = 2.6,
  dofBokehScale = 0,
}) => {
  const radialEffect = useMemo(() => new RadialBlurEffectImpl(0), []);

  // Enforce RULE.md #22: if shotPreset is provided, only fpv_hyper_flythrough may blur
  const radialPermitted =
    allowRadialBlur !== undefined
      ? allowRadialBlur
      : shotPreset !== undefined
        ? shotPreset === "fpv_hyper_flythrough"
        : true;

  const effectiveRadial = radialPermitted
    ? Math.max(0, Math.min(1.5, radialBlurStrength))
    : 0;

  useLayoutEffect(() => {
    radialEffect.setStrength(effectiveRadial);
  }, [effectiveRadial, radialEffect]);

  useEffect(() => {
    return () => {
      radialEffect.dispose();
    };
  }, [radialEffect]);

  const useBloom = Boolean(config?.bloom);
  const useVignette = Boolean(config?.vignette);
  const useRadial = effectiveRadial > 0.005;
  const useDof = dofFocusDistance !== undefined && dofBokehScale > 0.05;

  if (!useBloom && !useVignette && !useRadial && !useDof) {
    return null;
  }

  return (
    <EffectComposer multisampling={0}>
      <>
        {useDof && (
          <DepthOfField
            worldFocusDistance={dofFocusDistance}
            worldFocusRange={dofFocusRange}
            bokehScale={Math.min(4.5, dofBokehScale)}
            height={360}
          />
        )}
        {useBloom && (
          <Bloom
            mipmapBlur
            luminanceThreshold={config?.bloomThreshold ?? 0.84}
            intensity={config?.bloomIntensity ?? 0.42}
          />
        )}
        {useRadial && <primitive object={radialEffect} />}
        {useVignette && <Vignette eskil={false} offset={0.3} darkness={vignetteDarkness} />}
      </>
    </EffectComposer>
  );
};
