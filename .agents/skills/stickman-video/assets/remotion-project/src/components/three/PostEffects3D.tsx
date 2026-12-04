import React, { useEffect, useLayoutEffect, useMemo } from "react";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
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
}

/**
 * Deterministic WebGL post-processing layer (Bloom + Radial Speed Motion Blur + optional Vignette).
 * Uses multisampling={0} for rock-solid ANGLE/headless Chrome stability during Remotion renders.
 */
export const PostEffects3D: React.FC<PostEffects3DProps> = ({
  config,
  radialBlurStrength = 0,
}) => {
  const radialEffect = useMemo(() => new RadialBlurEffectImpl(0), []);

  useLayoutEffect(() => {
    radialEffect.setStrength(Math.max(0, Math.min(1.5, radialBlurStrength)));
  }, [radialBlurStrength, radialEffect]);

  useEffect(() => {
    return () => {
      radialEffect.dispose();
    };
  }, [radialEffect]);

  const useBloom = Boolean(config?.bloom);
  const useVignette = Boolean(config?.vignette);
  const useRadial = radialBlurStrength > 0.005;

  if (!useBloom && !useVignette && !useRadial) {
    return null;
  }

  return (
    <EffectComposer multisampling={0}>
      <>
        {useBloom && (
          <Bloom
            mipmapBlur
            luminanceThreshold={config?.bloomThreshold ?? 0.85}
            intensity={config?.bloomIntensity ?? 0.45}
          />
        )}
        {useRadial && <primitive object={radialEffect} />}
        {useVignette && <Vignette eskil={false} offset={0.28} darkness={0.42} />}
      </>
    </EffectComposer>
  );
};
