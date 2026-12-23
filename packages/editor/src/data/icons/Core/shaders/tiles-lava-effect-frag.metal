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
    float2 uv = mix(uvA, uvB, float2(_50.animationScale)) * 2.0;
    float2 param = uv;
    int param_1 = _50.imageVariationsCount;
    float3 _183 = getRandomVariationUV(param, param_1);
    return imageTexture.sample(imageTextureSmplr, _183.xy, uint(rint(_183.z)));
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

fragment main0_out main0(main0_in in [[stage_in]], constant EffectUniforms& _50 [[buffer(0)]], texture2d<float> mask1Texture [[texture(0)]], texture2d<float> mask2Texture [[texture(1)]], texture2d<float> waterMaskTexture [[texture(2)]], texture2d<float> noiseTexture1 [[texture(3)]], texture2d<float> noiseTexture2 [[texture(4)]], texture2d_array<float> imageTexture [[texture(5)]], sampler mask1TextureSmplr [[sampler(0)]], sampler mask2TextureSmplr [[sampler(1)]], sampler waterMaskTextureSmplr [[sampler(2)]], sampler noiseTexture1Smplr [[sampler(3)]], sampler noiseTexture2Smplr [[sampler(4)]], sampler imageTextureSmplr [[sampler(5)]], float4 gl_FragCoord [[position]])
{
    main0_out out = {};
    float time = _50.uTime * 9.9999997473787516355514526367188e-06;
    float imageTexScale = 5.0;
    float3 effectMask = waterMaskTexture.read(uint2(int2(gl_FragCoord.xy)), 0).xyz;
    float4 foamColor = _50.uFoamColor * 10.0;
    float4 specularLightness = _50.uSpecularLightness * 10.0;
    float intensity = _50.animationScale;
    float2 noiseUV = in.vUV * _50.reflectionThreshold;
    float speedbase = 10.0 * _50.animationSpeed;
    float2 uvDir2 = float2(speedbase) / specularLightness.xy;
    float2 uvDir1 = float2(speedbase) / foamColor.xy;
    float2 param = noiseUV;
    float2 param_1 = uvDir1;
    float param_2 = time * 200.0;
    float2 warpUV1 = panningUVs(param, param_1, param_2);
    float2 param_3 = noiseUV;
    float2 param_4 = uvDir2;
    float param_5 = time * 200.0;
    float2 warpUV2 = panningUVs(param_3, param_4, param_5);
    float2 _noise1 = noiseTexture1.sample(noiseTexture1Smplr, warpUV1).xy;
    float2 _noise2 = noiseTexture1.sample(noiseTexture1Smplr, warpUV2).xy;
    float2 uv1 = mix(float2(_noise1.x, _noise2.x), in.vUV, float2(intensity));
    float2 uv2 = mix(float2(_noise2.x, _noise1.x), in.vUV, float2(intensity));
    float2 uv3 = float2(_noise2.y, _noise1.y);
    float _noise3 = noiseTexture2.sample(noiseTexture2Smplr, ((uv2 * 3.0) + uv3)).x;
    float2 param_6 = uv1;
    float2 param_7 = in.vUV + float2(0.300000011920928955078125);
    float2 param_8 = uv2;
    float2 param_9 = in.vUV;
    float4 finalimage = mix(fetchImageTexture(param_6, param_7, _50, imageTexture, imageTextureSmplr), fetchImageTexture(param_8, param_9, _50, imageTexture, imageTextureSmplr), float4(fast::clamp(_noise3, 0.0, 1.0)));
    float4 colour = float4(0.0);
    float2 _342 = (finalimage.xy * (0.75 * _50.specularThreshold)) * float2(2.0 * effectMask.z, effectMask.z);
    colour.x = _342.x;
    colour.y = _342.y;
    float4 _359 = colour;
    float2 _361 = _359.xy + (float2(effectMask.z, 0.5 * effectMask.z) * (0.75 * _50.darkThreshold));
    colour.x = _361.x;
    colour.y = _361.y;
    colour += finalimage;
    colour *= (1.0 - effectMask.y);
    float4 param_10 = in.maskUVs;
    float param_11 = _50.timeRaw;
    float maskValue = fetchMaskTexture(mask1Texture, mask1TextureSmplr, mask2Texture, mask2TextureSmplr, param_10, param_11);
    out.fragColor = colour * maskValue;
    float light = fast::max(colour.x, fast::max(colour.y, colour.z));
    light = fast::clamp(light + ((colour.x + colour.y) + colour.z), 0.0, 1.0);
    out.lightColor = float4(light, light * 0.699999988079071044921875, light * 0.5, _50.lightmapAlpha) * maskValue;
    return out;
}

