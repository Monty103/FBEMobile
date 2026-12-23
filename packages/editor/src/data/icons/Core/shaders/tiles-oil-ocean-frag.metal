#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct EffectUniforms
{
    float2 resolution;
    float2 backgroundOffset;
    float padding_0;
    float timeRaw;
    float uTime;
    float zoom;
    float4 uSpecularLightness;
    float4 uFoamColor;
    float animationSpeed;
    float animationScale;
    float darkThreshold;
    float reflectionThreshold;
    float specularThreshold;
    float daytimeAlpha;
    uint isPuddle;
    float lightmapAlpha;
    int imageVariationsCount;
};

struct main0_out
{
    float4 fragColor [[color(0)]];
    float4 lightColor [[color(1)]];
};

struct main0_in
{
    float2 vUV [[user(locn0)]];
    float4 vColor [[user(locn1)]];
    float4 maskUVs [[user(locn2)]];
};

static inline __attribute__((always_inline))
float2 panningUVs(thread const float2& uv, thread const float2& speed, thread const float& time)
{
    return uv + sin(float2(time) / speed);
}

static inline __attribute__((always_inline))
float random(thread const float2& st)
{
    float s = dot(st, float2(12.345600128173828125, 34.141498565673828125));
    return fract(sin(s) * 45678.8984375);
}

static inline __attribute__((always_inline))
float3 getRandomVariationUV(thread const float2& uv, thread const int& variationsCount)
{
    float2 param = floor(uv);
    return float3(uv, floor(random(param) * float(variationsCount)));
}

static inline __attribute__((always_inline))
float4 fetchImageTexture2(texture2d_array<float> tex, sampler texSmplr, thread const float2& uvA, thread const float2& uvB, constant EffectUniforms& _61)
{
    float2 uv = mix(uvA, uvB, float2(0.800000011920928955078125)) * 1.75;
    float2 param = uv;
    int param_1 = _61.imageVariationsCount;
    float3 _194 = getRandomVariationUV(param, param_1);
    return tex.sample(texSmplr, _194.xy, uint(rint(_194.z)));
}

static inline __attribute__((always_inline))
float3 overlay(thread const float3& image1, thread const float3& image2, thread const float& opacity)
{
    float3 multiply = (image1 * 2.0) * image2;
    float3 screen = float3(1.0) - (((float3(1.0) - image1) * 2.0) * (float3(1.0) - image2));
    float threshold = step(dot(image1, float3(0.2989999949932098388671875, 0.58700001239776611328125, 0.114000000059604644775390625)), 0.5);
    float3 result = mix(screen, multiply, float3(threshold));
    return mix(image1, result, float3(opacity));
}

static inline __attribute__((always_inline))
float fetchMaskTexture(texture2d<float> mask1Texture, sampler mask1TextureSmplr, texture2d<float> mask2Texture, sampler mask2TextureSmplr, thread const float4& maskUVs, thread const float& time)
{
    float mask = 1.0;
    float2 mask1UV = maskUVs.xy;
    float2 mask2UV = maskUVs.zw;
    if (mask1UV.x > (-1.0))
    {
        mask = mask1Texture.sample(mask1TextureSmplr, mask1UV).x;
        if (mask2UV.x > (-1.0))
        {
            mask *= mask2Texture.sample(mask2TextureSmplr, mask2UV).x;
        }
        else
        {
            if (mask2UV.x <= (-2.0))
            {
                float timeScale = (-mask2UV.x) - 2.0;
                float wave = (sin((time * timeScale) + mask2UV.y) + 1.0) * 0.357142865657806396484375;
                mask = 1.0 - smoothstep(wave, wave + 0.300000011920928955078125, 1.0 - mask);
            }
        }
    }
    return mask;
}

fragment main0_out main0(main0_in in [[stage_in]], constant EffectUniforms& _61 [[buffer(0)]], texture2d<float> mask1Texture [[texture(0)]], texture2d<float> mask2Texture [[texture(1)]], texture2d<float> waterMaskTexture [[texture(2)]], texture2d<float> noiseTexture [[texture(3)]], texture2d<float> gradientTexture [[texture(4)]], texture2d_array<float> imageTexture [[texture(5)]], texture2d_array<float> normalTexture [[texture(6)]], sampler mask1TextureSmplr [[sampler(0)]], sampler mask2TextureSmplr [[sampler(1)]], sampler waterMaskTextureSmplr [[sampler(2)]], sampler noiseTextureSmplr [[sampler(3)]], sampler gradientTextureSmplr [[sampler(4)]], sampler imageTextureSmplr [[sampler(5)]], sampler normalTextureSmplr [[sampler(6)]], float4 gl_FragCoord [[position]])
{
    main0_out out = {};
    float time = _61.uTime * 9.9999997473787516355514526367188e-06;
    float imageTexScale = 5.0;
    float4 waterColour = in.vColor;
    float4 foamColor = _61.uFoamColor * 10.0;
    float4 specularLightness = _61.uSpecularLightness * 10.0;
    float speedbase = 10.0 * _61.animationSpeed;
    float2 uvDir1 = float2(speedbase) / foamColor.xy;
    float2 uvDir2 = float2(speedbase) / specularLightness.xy;
    float3 mask = waterMaskTexture.read(uint2(int2(gl_FragCoord.xy)), 0).xyz;
    float2 param = in.vUV;
    float2 param_1 = uvDir1;
    float param_2 = time * 1000.0;
    float2 panUVs = panningUVs(param, param_1, param_2);
    float4 noiseImage0 = noiseTexture.sample(noiseTextureSmplr, (panUVs * _61.reflectionThreshold));
    float4 noiseImage1 = noiseTexture.sample(noiseTextureSmplr, ((-panUVs) * _61.reflectionThreshold));
    float2 uv1 = (in.vUV + (float2(noiseImage0.x, noiseImage1.x) * 0.02099999971687793731689453125)) * (1.0 - (mask.y * 0.00025000001187436282634735107421875));
    float2 param_3 = uv1;
    float2 param_4 = uv1;
    float4 tileImage = fetchImageTexture2(imageTexture, imageTextureSmplr, param_3, param_4, _61);
    float3 tileTexture = tileImage.xyz / float3(tileImage.w * 1.7999999523162841796875);
    float3 param_5 = tileTexture;
    float3 param_6 = waterColour.xyz;
    float param_7 = 0.5;
    tileTexture = overlay(param_5, param_6, param_7);
    float tileHeight = tileImage.w - mask.y;
    float2 param_8 = (uv1 + float2(tileHeight / 30.0)) * _61.darkThreshold;
    float2 param_9 = uvDir2;
    float param_10 = time * 1000.0;
    float2 panUVs3 = panningUVs(param_8, param_9, param_10);
    float2 param_11 = (uv1 + float2(tileHeight / 30.0)) * _61.darkThreshold;
    float2 param_12 = (-uvDir2) / float2(1.0099999904632568359375);
    float param_13 = time * 1000.0;
    float2 panUVs4 = panningUVs(param_11, param_12, param_13);
    float4 noiseImage2 = noiseTexture.sample(noiseTextureSmplr, panUVs3);
    float4 noiseImage3 = noiseTexture.sample(noiseTextureSmplr, panUVs4);
    float2 param_14 = (uv1 + float2(tileHeight / 20.0)) * 0.60000002384185791015625;
    float2 param_15 = uvDir2;
    float param_16 = time * 1000.0;
    float2 panUVs5 = panningUVs(param_14, param_15, param_16);
    float2 param_17 = (uv1 + float2(tileHeight / 20.0)) * 0.60000002384185791015625;
    float2 param_18 = (-uvDir2) / float2(1.0099999904632568359375);
    float param_19 = time * 1000.0;
    float2 panUVs6 = panningUVs(param_17, param_18, param_19);
    float4 noiseImage4 = noiseTexture.sample(noiseTextureSmplr, panUVs5);
    float4 noiseImage5 = noiseTexture.sample(noiseTextureSmplr, panUVs6);
    float detailNoise = noiseImage4.y * noiseImage5.y;
    float maskNoise = noiseImage2.z * noiseImage3.y;
    mask *= (float3(detailNoise) + (mask * 0.100000001490116119384765625));
    float2 param_20 = uv1;
    float2 param_21 = uv1;
    float4 tileNormal = fetchImageTexture2(normalTexture, normalTextureSmplr, param_20, param_21, _61);
    float3 tileHighlight = fast::clamp(powr(tileNormal.xyz, float3(1.2000000476837158203125)), float3(0.0), float3(1.0));
    float tileHighlightMask = fast::clamp(powr(noiseImage0.x * 2.0, 4.0), 0.0, 1.0);
    tileTexture = mix(tileTexture + tileHighlight, tileTexture, float3(1.0 - (fast::clamp(tileHighlightMask, 0.0, 1.0) * 0.5)));
    float3 param_22 = float3(detailNoise);
    float3 param_23 = float3(powr(tileHeight + (mask.y * 10.0), 1.0));
    float param_24 = 0.0;
    detailNoise = overlay(param_22, param_23, param_24).x;
    float oilMask = (1.5 * mix(fast::clamp(1.0 - tileHeight, 0.0, 1.0) - fast::clamp(tileHeight, 0.0, 1.0), 1.0 - tileHeight, 0.89999997615814208984375)) + (mask.y * 10.0);
    oilMask = mix(oilMask * powr(maskNoise, 1.0), oilMask, 0.0);
    float3 gradientImage = powr(gradientTexture.sample(gradientTextureSmplr, (float2(detailNoise, 10.0) * 5.0)).xyz, float3(1.2000000476837158203125));
    float3 param_25 = tileTexture;
    float3 param_26 = gradientImage;
    float param_27 = fast::clamp(oilMask * 2.0, 0.0, 1.0) / _61.animationScale;
    float4 finalColor = float4(mix(overlay(param_25, param_26, param_27), tileTexture, float3(0.0)), 1.0);
    out.fragColor = finalColor;
    float4 param_28 = in.maskUVs;
    float param_29 = _61.timeRaw;
    out.fragColor *= fetchMaskTexture(mask1Texture, mask1TextureSmplr, mask2Texture, mask2TextureSmplr, param_28, param_29);
    out.lightColor = float4(0.0, 0.0, 0.0, out.fragColor.w * _61.lightmapAlpha);
    return out;
}

