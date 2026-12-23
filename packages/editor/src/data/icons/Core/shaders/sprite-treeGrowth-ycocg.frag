#version 330

layout(std140) uniform fsConstants
{
    vec2 invLeafTexSize;
    vec2 strength;
    vec2 distort;
    vec2 speed;
    float time;
    float inverseExpectedUVDerivative;
    uint debug;
} _213;

uniform sampler2D texWarpGrowth;
uniform sampler2D texWarpTrunk;
uniform sampler2D texWarpHarvest;
uniform sampler2D tex;
uniform sampler2D texDistortion;
uniform sampler2D texAlpha;
uniform sampler2D texAlphaHarvest;
uniform sampler2D texAlphaTrunk;

flat in vec4 spriteAlphaWarpQuad;
in vec4 vTint;
flat in uint vExtra;
flat in float progress;
in vec2 vUVGrowth;
in vec2 vUVSprite;
flat in vec4 spriteTrunkWarpQuad;
flat in vec4 spriteHarvestWarpQuad;
flat in vec4 spriteColorQuad;
flat in vec4 spriteDistortionQuad;
layout(location = 0) out vec4 fragColor;
flat in float vColorGreyModifier;
layout(location = 1) out vec4 lightColor;

float reframeCurve(float curveValue)
{
    return 1.0 - clamp((1.0 - curveValue) * 1.11099994182586669921875, 0.0, 1.0);
}

vec2 verticallyFlipUV(vec2 uv)
{
    return vec2(uv.x, 1.0 - uv.y);
}

vec2 mapUVToRegion(vec2 normalizedUV, vec4 region)
{
    return region.xy + (normalizedUV * region.zw);
}

vec2 distortLocalUV(vec2 localUV, vec2 offset, ivec2 atlasSizePixels)
{
    float localTime = _213.time + (((vTint.x + vTint.y) + vTint.z) * 5.0);
    vec2 distortion = vec2(offset.x * sin((offset.y * _213.distort.x) + (localTime * _213.speed.x)), offset.x * cos((offset.y * _213.distort.y) + (localTime * _213.speed.y)));
    vec2 localPixelXY = localUV * vec2(atlasSizePixels);
    distortion *= (dFdx(localPixelXY.x) * _213.inverseExpectedUVDerivative);
    return (floor(localPixelXY) + (distortion * _213.strength)) * _213.invLeafTexSize;
}

vec4 YCoCgToRGB(vec4 ycocg, float alpha)
{
    float Y = ycocg.w;
    float scale = 1.0 / ((31.875 * ycocg.z) + 1.0);
    float Co = (ycocg.x - 0.501960813999176025390625) * scale;
    float Cg = (ycocg.y - 0.501960813999176025390625) * scale;
    float R = (Y + Co) - Cg;
    float G = Y + Cg;
    float B = (Y - Co) - Cg;
    return vec4(R, G, B, alpha);
}

vec4 warpGrowingPlantAlpha(inout vec4 color, sampler2D texAlpha_1, vec2 normalizedUV, float growthProgress)
{
    vec2 param = normalizedUV;
    vec4 param_1 = spriteAlphaWarpQuad;
    float alphaWarp = texture(texAlpha_1, mapUVToRegion(param, param_1)).x;
    float oldAlpha = color.w;
    color.w = max(oldAlpha - clamp(100.0 * (growthProgress - alphaWarp), 0.0, 1.0), 0.0);
    float _195 = color.w;
    vec4 _198 = color;
    vec3 _200 = _198.xyz * (_195 / oldAlpha);
    color.x = _200.x;
    color.y = _200.y;
    color.z = _200.z;
    return color;
}

vec4 getLightColor(vec4 color, uint extra)
{
    vec4 _116;
    if ((extra & 48u) != 0u)
    {
        _116 = vec4(color.xyz, 0.0);
    }
    else
    {
        _116 = vec4(0.0, 0.0, 0.0, color.w);
    }
    return _116;
}

vec4 getFragColor(vec4 color, uint extra)
{
    bvec4 _141 = bvec4((extra & 16u) != 0u);
    return vec4(_141.x ? vec4(0.0).x : color.x, _141.y ? vec4(0.0).y : color.y, _141.z ? vec4(0.0).z : color.z, _141.w ? vec4(0.0).w : color.w);
}

void main()
{
    uint warpedPart = (vExtra >> uint(8)) & 3u;
    float progressCurveRG = 2.0 * pow(progress, 2.5468719005584716796875);
    float progressCurveB = pow(progress, 4.061870098114013671875);
    vec2 growthWarp = texture(texWarpGrowth, vUVGrowth).xy;
    float param = progressCurveRG;
    vec2 growthWarpLinear = vec2((growthWarp.x - 0.5) * reframeCurve(param), 0.0);
    float param_1 = progressCurveB;
    vec2 growthWarpQuadratic = ((vUVSprite - vec2(0.300000011920928955078125, 0.20000000298023223876953125)) * pow(growthWarp.y * reframeCurve(param_1), 2.0)) * 1000.0;
    vec2 trunkWarpUV = clamp((growthWarpLinear + growthWarpQuadratic) + vUVSprite, vec2(0.0), vec2(1.0));
    vec2 param_2 = trunkWarpUV;
    vec2 param_3 = verticallyFlipUV(param_2);
    vec4 param_4 = spriteTrunkWarpQuad;
    vec2 trunkWarp = texture(texWarpTrunk, mapUVToRegion(param_3, param_4)).xy;
    vec2 trunkWarpLinear = (trunkWarp - vec2(0.5)) * progressCurveRG;
    vec2 trunkUV = clamp((trunkWarpLinear + growthWarpQuadratic) + trunkWarpUV, vec2(0.0), vec2(1.0));
    vec2 normalizedUV;
    if (warpedPart == 1u)
    {
        vec2 param_5 = trunkUV;
        vec2 param_6 = verticallyFlipUV(param_5);
        vec4 param_7 = spriteHarvestWarpQuad;
        vec2 harvestWarp = texture(texWarpHarvest, mapUVToRegion(param_6, param_7)).xy;
        vec2 harvestWarpLinear = (harvestWarp - vec2(0.5)) * progressCurveRG;
        vec2 harvestUV = clamp(trunkUV + harvestWarpLinear, vec2(0.0), vec2(1.0));
        vec2 param_8 = harvestUV;
        normalizedUV = verticallyFlipUV(param_8);
    }
    else
    {
        vec2 param_9 = trunkUV;
        normalizedUV = verticallyFlipUV(param_9);
    }
    vec2 param_10 = normalizedUV;
    vec4 param_11 = spriteColorQuad;
    vec2 colorUV = mapUVToRegion(param_10, param_11);
    if (warpedPart == 1u)
    {
        ivec2 texSize = textureSize(tex, 0);
        vec2 param_12 = normalizedUV;
        vec4 param_13 = spriteDistortionQuad;
        vec4 offset = texture(texDistortion, mapUVToRegion(param_12, param_13));
        vec2 param_14 = colorUV;
        vec2 param_15 = offset.xy;
        ivec2 param_16 = texSize;
        colorUV = distortLocalUV(param_14, param_15, param_16);
    }
    vec4 param_17 = texture(tex, colorUV);
    float param_18 = texture(texAlpha, colorUV).x;
    vec4 sampledPixel = YCoCgToRGB(param_17, param_18);
    if (sampledPixel.w < 0.100000001490116119384765625)
    {
        discard;
    }
    else
    {
        if (warpedPart == 1u)
        {
            vec4 param_19 = sampledPixel;
            vec2 param_20 = normalizedUV;
            float param_21 = progress;
            vec4 _488 = warpGrowingPlantAlpha(param_19, texAlphaHarvest, param_20, param_21);
            fragColor = _488;
            float grayscale = ((fragColor.x + fragColor.y) + fragColor.z) / 4.0;
            vec4 _503 = fragColor;
            vec3 _508 = mix(vec3(grayscale), _503.xyz, vec3(vColorGreyModifier));
            fragColor.x = _508.x;
            fragColor.y = _508.y;
            fragColor.z = _508.z;
        }
        else
        {
            vec4 param_22 = sampledPixel;
            vec2 param_23 = normalizedUV;
            float param_24 = progress;
            vec4 _523 = warpGrowingPlantAlpha(param_22, texAlphaTrunk, param_23, param_24);
            fragColor = _523;
        }
    }
    fragColor *= vTint;
    vec4 param_25 = fragColor;
    uint param_26 = vExtra;
    lightColor = getLightColor(param_25, param_26);
    vec4 param_27 = fragColor;
    uint param_28 = vExtra;
    fragColor = getFragColor(param_27, param_28);
}

