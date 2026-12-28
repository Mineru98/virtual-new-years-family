import { ShaderChunk } from 'three';

/**
 * 해돋이에 맞춘 필름 톤. AgX로 밝은 주황이 노랗게 타지 않고 부드럽게 하얘지게 한 뒤,
 * 어두운 곳에는 푸른빛, 밝은 곳에는 금빛을 조금 더하고 채도를 되살린다.
 */
const grade = /* glsl */ `
vec3 CustomToneMapping(vec3 color) {
  const mat3 toAgx = mat3(vec3(0.842479062253094, 0.0423282422610123, 0.0423756549057051), vec3(0.0784335999999992, 0.878468636469772, 0.0784336), vec3(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  const mat3 fromAgx = mat3(vec3(1.19687900512017, -0.0528968517574562, -0.0529716355144438), vec3(-0.0980208811401368, 1.15190312990417, -0.0980434501171241), vec3(-0.0990297440797205, -0.0989611768448433, 1.15107367264116));
  color = max(color * toneMappingExposure, 0.0);
  color = toAgx * color;
  color = clamp((log2(max(color, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = color * color, x4 = x2 * x2;
  color = 15.5 * x4 * x2 - 40.14 * x4 * color + 31.96 * x4 - 6.868 * x2 * color + 0.4298 * x2 + 0.1191 * color - 0.00232;
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = pow(max(color, 0.0), vec3(1.2));
  luma = pow(max(luma, 0.0), 1.2);
  color = luma + (color - luma) * 1.24;
  color += (1.0 - smoothstep(0.0, 0.42, luma)) * vec3(-0.006, 0.0, 0.014);
  color *= mix(vec3(1.0), vec3(1.035, 1.0, 0.955), smoothstep(0.35, 0.95, luma));
  color = fromAgx * color;
  return clamp(pow(max(color, 0.0), vec3(2.2)), 0.0, 1.0);
}`;

ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', grade);
