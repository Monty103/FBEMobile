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
float4 fetchImageTexture(thread const float2& uvA, thread const float2& uvB, constant EffectUniforms& _50, texture2d_array<float> imageTexture, sampler imageTextureSmplr)
{
    float2 uv = mix(uvA, uvB, float2(0.800000011920928955078125)) * 1.75;
    float2 param = uv;
    int param_1 = _50.imageVariationsCount;
    float3 _191 = getRandomVariationUV(param, param_1);
    return imageTexture.sample(imageTextureSmplr, _191.xy, uint(rint(_191.z)));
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

fragment main0_out main0(main0_in in [[stage_in]], constant EffectUniforms& _50 [[buffer(0)]], texture2d<float> mask1Texture [[texture(0)]], texture2d<float> mask2Texture [[texture(1)]], texture2d<float> waterMaskTexture [[texture(2)]], texture2d<float> noiseTexture [[texture(3)]], texture2d_array<float> imageTexture [[texture(4)]], sampler mask1TextureSmplr [[sampler(0)]], sampler mask2TextureSmplr [[sampler(1)]], sampler waterMaskTextureSmplr [[sampler(2)]], sampler noiseTextureSmplr [[sampler(3)]], sampler imageTextureSmplr [[sampler(4)]], float4 gl_FragCoord [[position]])
{
    main0_out out = {};
    float time = _50.uTime * 9.9999997473787516355514526367188e-06;
    float timePan = time * 100.0;
    float imageTexScale = 5.0;
    float4 waterColour = in.vColor;
    float4 rawMask = waterMaskTexture.read(uint2(int2(gl_FragCoord.xy)), 0);
    float4 foamColor = _50.uFoamColor * 10.0;
    float4 specularLightness = _50.uSpecularLightness * 10.0;
    float depth = _50.animationScale * 0.89999997615814208984375;
    float2 uv = in.vUV;
    float2 noiseUV = uv * _50.reflectionThreshold;
    float speedBase = 10.0 * _50.animationSpeed;
    float2 uvDir = float2(speedBase) / foamColor.xy;
    float2 param = noiseUV;
    float2 param_1 = uvDir;
    float param_2 = timePan;
    float4 _noise1 = noiseTexture.sample(noiseTextureSmplr, panningUVs(param, param_1, param_2));
    float2 uvDir2 = float2(speedBase) / specularLightness.xy;
    float2 param_3 = noiseUV * 2.0;
    float2 param_4 = uvDir2;
    float param_5 = timePan;
    float4 _noise2 = noiseTexture.sample(noiseTextureSmplr, panningUVs(param_3, param_4, param_5));
    float2 param_6 = noiseUV * 2.0;
    float2 param_7 = uvDir2 / float2(3.0);
    float param_8 = timePan;
    float4 _noise3 = noiseTexture.sample(noiseTextureSmplr, panningUVs(param_6, param_7, param_8));
    float2 panningUV1 = float2(_noise1.x, _noise2.x);
    float2 panningUV2 = float2(_noise1.y, _noise2.y);
    float2 panningUV3 = _noise3.xy;
    float2 uv1 = mix(panningUV1, uv, float2(0.89999997615814208984375));
    float2 uv2 = mix(uv1, uv, float2(0.60000002384185791015625));
    float2 uv3 = mix(uv1, uv, float2(1.0));
    float2 uv4 = panningUV2.yx;
    float2 uv5 = mix(uv1, uv, float2(0.89999997615814208984375));
    float4 _noise4 = noiseTexture.sample(noiseTextureSmplr, ((float2(panningUV3.x) * 12.0) + uv4));
    float sinTime = sin(time * 500.0) / 800.0;
    float cosTime = 1.0;
    float2 newTime = mix(uvDir2, uvDir, float2((1.0 + sinTime) / 2.0));
    float2 param_9 = uv2 * 5.0;
    float2 param_10 = float2(1.0) - newTime;
    float param_11 = timePan;
    float4 caustic1 = noiseTexture.sample(noiseTextureSmplr, panningUVs(param_9, param_10, param_11));
    float2 param_12 = uv2 * 10.0;
    float2 param_13 = float2(cosTime) - uvDir2;
    float param_14 = timePan;
    float4 caustic2 = noiseTexture.sample(noiseTextureSmplr, panningUVs(param_12, param_13, param_14));
    float2 param_15 = uv5 * 10.0;
    float2 param_16 = float2(1.0) - newTime;
    float param_17 = timePan;
    float4 wave1 = noiseTexture.sample(noiseTextureSmplr, panningUVs(param_15, param_16, param_17));
    float2 param_18 = uv3 * 10.0;
    float2 param_19 = (float2(1.0) - newTime) * 10.0;
    float param_20 = timePan;
    float2 param_21 = uv1 * 15.0;
    float2 param_22 = newTime;
    float param_23 = timePan;
    float specular = noiseTexture.sample(noiseTextureSmplr, panningUVs(param_18, param_19, param_20)).w * noiseTexture.sample(noiseTextureSmplr, panningUVs(param_21, param_22, param_23)).y;
    float2 param_24 = uv;
    float2 param_25 = uv;
    caustic1 = mix(caustic1, caustic2, float4(fast::clamp(fetchImageTexture(param_24, param_25, _50, imageTexture, imageTextureSmplr).w - 0.100000001490116119384765625, 0.0, 1.0)));
    float2 param_26 = uv2 * 10.0;
    float2 param_27 = float2(1.0) - newTime;
    float param_28 = timePan;
    float2 param_29 = uv5 * 10.0;
    float2 param_30 = newTime.yx / float2(1.5);
    float param_31 = timePan;
    float4 deepWater = fast::max(float4(float3(noiseTexture.sample(noiseTextureSmplr, panningUVs(param_26, param_27, param_28)).w) / float3(8.0), 0.0), float4(float3(noiseTexture.sample(noiseTextureSmplr, panningUVs(param_29, param_30, param_31)).w) / float3(10.0), 0.0));
    waterColour -= mix(float4(float3(noiseTexture.sample(noiseTextureSmplr, (uv2 * 10.0)).w / 8.0), 0.0), deepWater, float4(fast::clamp(depth - 0.5, 0.0, 1.0)));
    waterColour = mix(waterColour, float4(waterColour.x * (noiseTexture.sample(noiseTextureSmplr, (in.vUV * 0.100000001490116119384765625)).w * 2.0), waterColour.y * (noiseTexture.sample(noiseTextureSmplr, ((in.vUV * 0.100000001490116119384765625) + float2(0.5))).w * 2.0), waterColour.z * (noiseTexture.sample(noiseTextureSmplr, ((in.vUV * (-0.100000001490116119384765625)) + float2(0.5))).w * 2.0), 1.0), float4(0.100000001490116119384765625));
    float2 param_32 = uv1;
    float2 param_33 = uv + float2(0.300000011920928955078125);
    float2 param_34 = uv1;
    float2 param_35 = uv + float2(0.300000011920928955078125);
    float4 finalImage = mix(float4(fetchImageTexture(param_32, param_33, _50, imageTexture, imageTextureSmplr).xyz, 1.0), waterColour, float4(1.0 - fast::clamp((fetchImageTexture(param_34, param_35, _50, imageTexture, imageTextureSmplr).w - _50.darkThreshold) / (depth * 1.5), 0.0, 1.0)));
    float4 caustics = float4((float3(0.9412000179290771484375, 1.0, 0.419600009918212890625) * float3(caustic1.z)) * fast::clamp(1.0 - (depth * 0.5), 0.0, 1.0), 1.0);
    float4 wavesBreakup = fast::max(float4(0.0, 0.0, 0.0, 1.0), float4(0.976499974727630615234375, 1.0, 0.627499997615814208984375, 0.08200000226497650146484375) * float4(float3(wave1.y) * 0.189999997615814208984375, 1.0));
    float4 waves = fast::max(float4(0.0, 0.0, 0.0, 1.0), float4(0.976499974727630615234375, 1.0, 0.627499997615814208984375, 0.08200000226497650146484375) * float4(float3(wave1.y) * fast::clamp(1.0 - (depth * 0.949999988079071044921875), 0.0, 1.0), 1.0));
    float4 spec = float4((float3(0.5724999904632568359375, 0.91369998455047607421875, 1.0) * waterColour.xyz) * float3(powr(smoothstep(0.0, 0.800000011920928955078125, (specular + 0.20000000298023223876953125) - _noise4.x), 2.0)), 0.0);
    spec = fast::max(spec, spec + float4(float3(1.0) * float3(powr(smoothstep(0.0, 0.800000011920928955078125, (specular + _50.specularThreshold) - _noise4.x) * 3.0, 5.0)), 0.0));
    spec = fast::max(spec - float4(0.02999999932944774627685546875, 0.02999999932944774627685546875, 0.02999999932944774627685546875, 0.0), float4(0.0));
    spec = fast::clamp(spec, float4(0.0), float4(1.0));
    float4 mask = rawMask - float4(specular * 6.0);
    float waterShadow = smoothstep(0.85000002384185791015625 * rawMask.x, 0.89999997615814208984375, rawMask.x - (wavesBreakup.x * 2.0));
    float reflectionMask = smoothstep(0.449999988079071044921875 * rawMask.x, 0.699999988079071044921875, rawMask.x - (wavesBreakup.x * 4.0));
    float4 foamMask = float4(smoothstep(float3(0.64999997615814208984375), float3(2.0 - mask.z), float3(mask.z)), 0.0);
    foamMask += fast::clamp((float4(smoothstep(float3(0.5 * mask.z), float3(0.550000011920928955078125 - mask.z), float3(mask.z)) * (1.0 - (wavesBreakup.x * 30.0)), 0.0) * 2.0) * mask.z, float4(0.0), float4(1.0));
    out.fragColor = mix(float4(finalImage.xyz, 1.0) + waves, (float4(finalImage.xyz, 1.0) + caustics) + waves, float4(fast::clamp(_50.daytimeAlpha, 0.300000011920928955078125, 1.0)));
    caustics = float4(powr(float3(1.0) - caustics.xyz, float3(3.0)), 1.0);
    waves = float4(powr(float3(1.0) - waves.xyz, float3(1.0)), 1.0);
    out.fragColor = mix(float4(finalImage.xyz, 1.0) / waves, (float4(finalImage.xyz, 1.0) / caustics) / waves, float4(fast::clamp(_50.daytimeAlpha - waterShadow, 0.300000011920928955078125, 1.0)));
    spec = float4(mix(spec.xyz, spec.xyz * waterColour.xyz, float3(0.64999997615814208984375)), spec.w);
    out.fragColor = float4(mix(out.fragColor.xyz, out.fragColor.xyz + spec.xyz, float3(0.75 + (0.25 * _50.daytimeAlpha))), 1.0);
    if (_50.isPuddle != 0u)
    {
        float2 param_36 = uv1;
        float2 param_37 = uv + float2(0.300000011920928955078125);
        out.fragColor *= (float4(1.0) - float4((((((waterColour.xyz * 0.800000011920928955078125) * smoothstep(0.5, 0.699999988079071044921875, reflectionMask)) * 1.5) * ((1.0 - fetchImageTexture(param_36, param_37, _50, imageTexture, imageTextureSmplr).w) * 2.0)) * 0.5) * _50.daytimeAlpha, 0.0));
    }
    else
    {
        out.fragColor += fast::clamp(foamMask, float4(0.0), float4(0.300000011920928955078125));
    }
    float4 param_38 = in.maskUVs;
    float param_39 = _50.timeRaw;
    out.fragColor *= ((1.0 - rawMask.y) * fetchMaskTexture(mask1Texture, mask1TextureSmplr, mask2Texture, mask2TextureSmplr, param_38, param_39));
    out.lightColor = float4(0.0, 0.0, 0.0, out.fragColor.w * _50.lightmapAlpha);
    return out;
}

