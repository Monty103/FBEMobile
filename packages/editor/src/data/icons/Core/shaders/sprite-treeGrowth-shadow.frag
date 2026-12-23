#version 330

layout(std140) uniform fsConstants
{
    vec2 invShadowTexSize;
    float time;
    float inverseExpectedUVDerivativeTimesStrength;
} _215;

uniform sampler2D texWarpShadow;
uniform sampler2D tex;
uniform sampler2D texAlphaShadow;

flat in vec4 spriteAlphaWarpQuad;
in vec2 vUVShadow;
flat in float progress;
in vec2 vUVSprite;
flat in vec4 spriteColorQuad;
layout(location = 0) out vec4 fragColor;
in vec4 vTint;
flat in uint vExtra;

vec2 verticallyFlipUV(vec2 uv)
{
    return vec2(uv.x, 1.0 - uv.y);
}

vec2 mapUVToRegion(vec2 normalizedUV, vec4 region)
{
    return region.xy + (normalizedUV * region.zw);
}

float hmix(float a, float b)
{
    return fract(sin((a * 12.98980045318603515625) + b) * 43758.546875);
}

float hash3(float a, float b, float c)
{
    float param = a;
    float param_1 = b;
    float ab = hmix(param, param_1);
    float param_2 = a;
    float param_3 = c;
    float ac = hmix(param_2, param_3);
    float param_4 = b;
    float param_5 = c;
    float bc = hmix(param_4, param_5);
    float param_6 = ac;
    float param_7 = bc;
    float param_8 = ab;
    float param_9 = hmix(param_6, param_7);
    return hmix(param_8, param_9);
}

float getNoise(vec2 p, float time)
{
    float param = p.x;
    float param_1 = p.y;
    float param_2 = time;
    return hash3(param, param_1, param_2);
}

vec4 warpGrowingPlantAlpha(inout vec4 color, sampler2D texAlpha, vec2 normalizedUV, float growthProgress)
{
    vec2 param = normalizedUV;
    vec4 param_1 = spriteAlphaWarpQuad;
    float alphaWarp = texture(texAlpha, mapUVToRegion(param, param_1)).x;
    float oldAlpha = color.w;
    color.w = max(oldAlpha - clamp(100.0 * (growthProgress - alphaWarp), 0.0, 1.0), 0.0);
    float _146 = color.w;
    vec4 _150 = color;
    vec3 _152 = _150.xyz * (_146 / oldAlpha);
    color.x = _152.x;
    color.y = _152.y;
    color.z = _152.z;
    return color;
}

void main()
{
    vec2 shadowWarp = texture(texWarpShadow, vUVShadow).xy;
    vec2 shadowWarpLinear = ((shadowWarp - vec2(0.5)) * 2.0) * pow(progress, 2.5468719005584716796875);
    vec2 param = clamp(vUVSprite + shadowWarpLinear, vec2(0.0), vec2(1.0));
    vec2 shadowUV = verticallyFlipUV(param);
    vec2 param_1 = shadowUV;
    vec4 param_2 = spriteColorQuad;
    vec2 localUV = mapUVToRegion(param_1, param_2) * vec2(textureSize(tex, 0));
    vec2 param_3 = floor(localUV);
    float param_4 = floor(_215.time);
    vec2 param_5 = floor(localUV.yx);
    float param_6 = floor(_215.time);
    vec2 past = vec2(getNoise(param_3, param_4), getNoise(param_5, param_6));
    vec2 param_7 = floor(localUV);
    float param_8 = ceil(_215.time);
    vec2 param_9 = floor(localUV.yx);
    float param_10 = ceil(_215.time);
    vec2 next = vec2(getNoise(param_7, param_8), getNoise(param_9, param_10));
    vec2 offset = (mix(past, next, vec2(fract(_215.time))) * 2.0) - vec2(1.0);
    offset *= (dFdx(localUV.x) * _215.inverseExpectedUVDerivativeTimesStrength);
    vec4 color = vec4(0.0, 0.0, 0.0, texture(tex, (localUV + offset) * _215.invShadowTexSize).x);
    vec4 param_11 = color;
    vec2 param_12 = shadowUV;
    float param_13 = progress;
    vec4 _292 = warpGrowingPlantAlpha(param_11, texAlphaShadow, param_12, param_13);
    color = _292;
    fragColor = color * vTint;
}

