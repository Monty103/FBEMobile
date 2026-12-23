#version 330

uniform sampler2D texWarp;
uniform sampler2D tex1;
uniform sampler2D tex2;

flat in uint vExtra;
in vec4 vTint;
flat in vec4 spriteColorQuad;
flat in vec4 spriteColorOriginalQuad;
flat in vec4 spriteWarpQuad;
flat in float progress;
in vec2 vUVTexture;
in vec2 vUVWarp;
layout(location = 0) out vec4 fragColor;

float curveRedGreen(float x)
{
    return pow(x, 2.5468719005584716796875);
}

float curveBlue(float x)
{
    return pow(x, 4.061870098114013671875);
}

bool isShadow()
{
    return (vExtra & 262144u) != 0u;
}

vec2 croppedToOriginal(vec2 uv)
{
    vec2 projectedUV = (uv * spriteColorQuad.zw) + spriteColorQuad.xy;
    return (projectedUV - spriteColorOriginalQuad.xy) / spriteColorOriginalQuad.zw;
}

vec2 getWarpUV(int slice, vec2 uv)
{
    vec2 param = uv;
    return spriteWarpQuad.xy + (spriteWarpQuad.zw * ((croppedToOriginal(param) * vec2(0.25, 1.0)) + vec2(0.25 * float(slice), 0.0)));
}

vec2 verticallyFlipUV(inout vec2 uv)
{
    uv.y = 1.0 - uv.y;
    return uv;
}

float reframeMagnitude(float magnitude)
{
    return 1.0 - clamp((1.0 - magnitude) * 1.11099994182586669921875, 0.0, 1.0);
}

bool isHarvest()
{
    return (vExtra & 524288u) != 0u;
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

float applyAlpha(float baseAlpha, float alphaWarp)
{
    float magnitude = 1.0 - progress;
    return max(baseAlpha - clamp(100.0 * (magnitude - alphaWarp), 0.0, 1.0), 0.0);
}

vec4 applySpriteFlags(inout vec4 color, vec4 tint, uint extra)
{
    if ((vExtra & 4u) != 0u)
    {
        color = vec4(color.www - color.xyz, color.w);
    }
    if ((vExtra & 2u) == 0u)
    {
        color *= tint;
    }
    else
    {
        float alpha = color.w * tint.w;
        vec3 x = (color.xyz * tint.xyz) * 2.0;
        vec3 y = vec3(alpha) - (((vec3(color.w) - color.xyz) * 2.0) * (vec3(tint.w) - tint.xyz));
        float _184;
        if (color.x < (0.5 * color.w))
        {
            _184 = x.x;
        }
        else
        {
            _184 = y.x;
        }
        color.x = _184;
        float _200;
        if (color.y < (0.5 * color.w))
        {
            _200 = x.y;
        }
        else
        {
            _200 = y.y;
        }
        color.y = _200;
        float _216;
        if (color.z < (0.5 * color.w))
        {
            _216 = x.z;
        }
        else
        {
            _216 = y.z;
        }
        color.z = _216;
        color.w = alpha;
    }
    if ((extra & 1u) != 0u)
    {
        vec4 _233 = color;
        vec3 _240 = vec3(dot(_233.xyz, vec3(0.2989999949932098388671875, 0.58700001239776611328125, 0.114000000059604644775390625)));
        color.x = _240.x;
        color.y = _240.y;
        color.z = _240.z;
    }
    return color;
}

vec4 applySpriteFlags(vec4 color)
{
    vec4 param = color;
    vec4 param_1 = vTint;
    uint param_2 = vExtra;
    vec4 _258 = applySpriteFlags(param, param_1, param_2);
    return _258;
}

void main()
{
    vec2 UVtextureWarped = vUVTexture - spriteWarpQuad.xy;
    if (any(notEqual(vUVWarp, vec2(-1.0))))
    {
        float param = 1.0 - progress;
        float progressCurveRG = curveRedGreen(param);
        float param_1 = 1.0 - progress;
        float progressCurveB = curveBlue(param_1);
        if (isShadow())
        {
            int param_2 = 1;
            vec2 param_3 = vUVWarp;
            vec2 shadowWarpRG = texture(texWarp, getWarpUV(param_2, param_3)).xy;
            vec2 param_4 = vUVWarp;
            vec2 _399 = verticallyFlipUV(param_4);
            vec2 shadowUV = _399 + ((shadowWarpRG - vec2(0.5)) * (2.0 * progressCurveRG));
            vec2 clampedShadowUV = clamp(shadowUV, vec2(0.0), vec2(1.0));
            vec2 param_5 = clampedShadowUV;
            vec2 _414 = verticallyFlipUV(param_5);
            UVtextureWarped = _414;
        }
        else
        {
            vec2 param_6 = vUVWarp;
            vec2 _419 = verticallyFlipUV(param_6);
            vec2 uvWarpInvV = _419;
            int param_7 = 2;
            vec2 param_8 = vUVWarp;
            float trunkWarpR = texture(texWarp, getWarpUV(param_7, param_8)).z;
            float param_9 = 2.0 * progressCurveRG;
            float processedR = (trunkWarpR - 0.5) * reframeMagnitude(param_9);
            int param_10 = 0;
            vec2 param_11 = vUVWarp;
            float trunkWarpB = texture(texWarp, getWarpUV(param_10, param_11)).z;
            float param_12 = progressCurveB;
            float warpBlue = pow(trunkWarpB * reframeMagnitude(param_12), 2.0) * 1000.0;
            vec2 processedB = ((vec2(0.300000011920928955078125, 0.20000000298023223876953125) - uvWarpInvV) * warpBlue) * (-1.0);
            vec2 trunkRGWarpUV = (vec2(processedR, 0.0) + processedB) + uvWarpInvV;
            vec2 clampedTrunkRGWarpUV = clamp(trunkRGWarpUV, vec2(0.0), vec2(1.0));
            vec2 param_13 = clampedTrunkRGWarpUV;
            vec2 _480 = verticallyFlipUV(param_13);
            int param_14 = 0;
            vec2 param_15 = _480;
            vec2 trunkWarpRG = texture(texWarp, getWarpUV(param_14, param_15)).xy;
            vec2 processedRG = (trunkWarpRG - vec2(0.5)) * (2.0 * progressCurveRG);
            vec2 trunkUV = (processedRG + processedB) + clampedTrunkRGWarpUV;
            vec2 clampedTrunkUV = clamp(trunkUV, vec2(0.0), vec2(1.0));
            if (isHarvest())
            {
                vec2 param_16 = trunkUV;
                vec2 _511 = verticallyFlipUV(param_16);
                int param_17 = 2;
                vec2 param_18 = _511;
                vec2 harvestWarpRG = texture(texWarp, getWarpUV(param_17, param_18)).xy;
                vec2 harvestUV = clampedTrunkUV + ((harvestWarpRG - vec2(0.5)) * (2.0 * progressCurveRG));
                vec2 clampedHarvestUV = clamp(harvestUV, vec2(0.0), vec2(1.0));
                vec2 param_19 = clampedHarvestUV;
                vec2 _533 = verticallyFlipUV(param_19);
                UVtextureWarped = _533;
            }
            else
            {
                vec2 param_20 = clampedTrunkUV;
                vec2 _537 = verticallyFlipUV(param_20);
                UVtextureWarped = _537;
            }
        }
    }
    vec2 expandedOffset = spriteColorQuad.xy;
    vec2 expandedSize = spriteColorQuad.zw;
    vec2 UVtexture = (UVtextureWarped * expandedSize) + expandedOffset;
    vec4 color = texture(tex1, UVtexture);
    bool debug = (vExtra & 512u) != 0u;
    bool yCoCg = (vExtra & 256u) != 0u;
    if (yCoCg)
    {
        vec4 param_21 = color;
        float param_22 = texture(tex2, UVtexture).x;
        color = YCoCgToRGB(param_21, param_22);
    }
    int param_23 = 3;
    vec2 param_24 = UVtextureWarped;
    vec2 warpedAlphaUV = getWarpUV(param_23, param_24);
    vec4 alphaColor = texture(texWarp, warpedAlphaUV);
    float alphaWarp = alphaColor.x;
    float param_25 = color.w;
    float param_26 = alphaWarp;
    color.w = applyAlpha(param_25, param_26);
    float _599 = color.w;
    vec4 _600 = color;
    vec3 _602 = _600.xyz * _599;
    color.x = _602.x;
    color.y = _602.y;
    color.z = _602.z;
    vec4 param_27 = color;
    color = applySpriteFlags(param_27);
    fragColor = color;
}

