#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct SpaceDustConstants
{
    float2 letfTopMapPosition;
    float2 pixelShift;
    float2 backgroundCenter;
    float2 platformOffset;
    float2 resolution;
    float zoom;
    float daytimeAlpha;
    float time;
    float animationSpeed;
    float platformSpeed;
    float maxPlatformSpeedEstimate;
};

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float2 vUV [[user(locn0)]];
};

static inline __attribute__((always_inline))
float2 panningUV2(thread const float2& uv, thread const float& speedX, thread const float& speedY, thread const float& time1, constant SpaceDustConstants& _32)
{
    float2 uvDist = uv;
    uvDist.x -= ((_32.time / 1000.0) * speedX);
    uvDist.y -= (time1 / 10.0);
    return fract(uvDist);
}

static inline __attribute__((always_inline))
float histogramSelect(thread const float& image, thread const float& position, thread const float& range)
{
    return 1.0 + (fast::min(image - position, position - image) / range);
}

static inline __attribute__((always_inline))
float histogramScan(thread const float& image, thread const float& position)
{
    return fast::clamp(image - (1.0 - position), 0.0, 1.0);
}

fragment main0_out main0(main0_in in [[stage_in]], constant SpaceDustConstants& _32 [[buffer(0)]], texture2d<float> noiseTexture [[texture(0)]], sampler noiseTextureSmplr [[sampler(0)]])
{
    main0_out out = {};
    float2 mapPosition = (_32.letfTopMapPosition + ((in.vUV * _32.resolution) / float2(32.0 * _32.zoom))) * 32.0;
    mapPosition += _32.platformOffset;
    float2 uv = mapPosition / float2(1536.0);
    uv /= float2(5.0);
    float maxSpeed = _32.maxPlatformSpeedEstimate;
    float2 platformOffset1 = _32.platformOffset / float2(3.0);
    float normalizedSpeed = _32.platformSpeed;
    float trueTime = 1.0 / (normalizedSpeed / (1.0 - _32.platformOffset.y));
    platformOffset1 = float2(platformOffset1.x, platformOffset1.y - (_32.time / 1000.0));
    float speckSpeed = _32.platformOffset.y / 0.5;
    float speedAsPercent = fast::clamp(normalizedSpeed / maxSpeed, 0.0, 1.0);
    float fadePeriod = 2.0;
    float2 closeUV = uv * 4.0;
    float2 midUV = (uv * 4.0) / float2(0.5);
    float2 closeUVDust = uv;
    float2 midUVDust = uv / float2(0.5);
    float2 closeUVDx = dfdx(closeUV);
    float2 closeUVDy = dfdy(closeUV);
    float2 midUVDx = dfdx(midUV);
    float2 midUVDy = dfdy(midUV);
    float2 closeUVDustDx = dfdx(closeUVDust);
    float2 closeUVDustDy = dfdy(closeUVDust);
    float2 midUVDustDx = dfdx(midUVDust);
    float2 midUVDustDy = dfdy(midUVDust);
    float2 param = midUV;
    float param_1 = 0.0;
    float param_2 = speckSpeed * 0.5;
    float param_3 = (-platformOffset1.y) * 4.0;
    midUV = panningUV2(param, param_1, param_2, param_3, _32);
    float2 param_4 = closeUV;
    float param_5 = 0.0;
    float param_6 = speckSpeed;
    float param_7 = (-platformOffset1.y) * 4.0;
    float2 panningCloseUV = panningUV2(param_4, param_5, param_6, param_7, _32);
    closeUV = panningCloseUV;
    float2 param_8 = midUVDust;
    float param_9 = 0.0;
    float param_10 = normalizedSpeed * 0.5;
    float param_11 = -platformOffset1.y;
    midUVDust = panningUV2(param_8, param_9, param_10, param_11, _32);
    float2 param_12 = closeUVDust;
    float param_13 = 0.0;
    float param_14 = normalizedSpeed;
    float param_15 = -platformOffset1.y;
    closeUVDust = panningUV2(param_12, param_13, param_14, param_15, _32);
    float speckMask = noiseTexture.sample(noiseTextureSmplr, closeUV, gradient2d(closeUVDx, closeUVDy)).w;
    float fadeMask = sin(platformOffset1.y / 2.0);
    float fadeTime = (fadeMask + 4.0) / 8.0;
    float param_16 = speckMask;
    float param_17 = fadeTime;
    float param_18 = 0.0500000007450580596923828125;
    float randomSpeckMask = fast::clamp(histogramSelect(param_16, param_17, param_18), 0.0, 1.0);
    float param_19 = speckMask;
    float param_20 = fadeTime;
    float param_21 = 0.0500000007450580596923828125;
    float randomSpeckMask3 = fast::clamp(histogramSelect(param_19, param_20, param_21), 0.0, 1.0);
    float closeDust = noiseTexture.sample(noiseTextureSmplr, closeUVDust, gradient2d(closeUVDustDx, closeUVDustDy)).x * 0.5;
    float midDust = noiseTexture.sample(noiseTextureSmplr, midUVDust, gradient2d(midUVDustDx, midUVDustDy)).x * 0.20000000298023223876953125;
    float param_22 = powr(noiseTexture.sample(noiseTextureSmplr, closeUV, gradient2d(closeUVDx, closeUVDy)).y, 0.4544999897480010986328125);
    float param_23 = speedAsPercent;
    float closeTrail = fast::clamp(histogramScan(param_22, param_23), 0.0, 1.0);
    float param_24 = powr(noiseTexture.sample(noiseTextureSmplr, midUV, gradient2d(midUVDx, midUVDy)).y, 0.4544999897480010986328125);
    float param_25 = speedAsPercent * 0.75;
    float midTrail = histogramScan(param_24, param_25);
    float closeSpeck = noiseTexture.sample(noiseTextureSmplr, closeUV, gradient2d(closeUVDx, closeUVDy)).z;
    float midSpeck = noiseTexture.sample(noiseTextureSmplr, midUV, gradient2d(midUVDx, midUVDy)).z;
    float3 mixDust = powr(fast::clamp(mix(float3(closeDust) * float3(0.968599975109100341796875, 0.917599976062774658203125, 0.749000012874603271484375), float3(midDust) * float3(1.0, 1.0, 0.89999997615814208984375), float3(0.5)), float3(0.0), float3(1.0)), float3(0.681749999523162841796875));
    mixDust *= ((float3(0.85490000247955322265625, 0.8471000194549560546875, 0.81959998607635498046875) * fast::min(_32.zoom / 2.0, 0.5)) * 3.0);
    float3 mixSpeck = (float3(closeSpeck) * float3(0.4783999919891357421875, 0.46270000934600830078125, 0.43529999256134033203125)) * (0.5 + (speedAsPercent * 0.5));
    mixSpeck = fast::clamp(mix(mixSpeck, mixSpeck + (float3(closeTrail) * float3(0.894100010395050048828125, 0.858799993991851806640625, 0.780399978160858154296875)), float3(1.0)) * float3(randomSpeckMask), float3(0.0), float3(1.0)) * 0.5;
    float3 mixFarSpeck = (float3(midSpeck) * float3(0.4941000044345855712890625, 0.474500000476837158203125, 0.4471000134944915771484375)) * (0.5 + (speedAsPercent * 0.5));
    mixFarSpeck = fast::clamp(mix(mixFarSpeck, mixFarSpeck + (float3(midTrail) * float3(1.0)), float3(1.0)) * float3(randomSpeckMask3), float3(0.0), float3(1.0)) * 0.5;
    out.fragColor = powr(float4((((mixSpeck + mixFarSpeck) * 2.0) + mixDust) * fast::clamp(_32.zoom * 2.0, 0.300000011920928955078125, 0.800000011920928955078125), (fast::clamp(mixSpeck + mixFarSpeck, float3(0.0), float3(1.0)) + (mixDust * 2.0)).x), float4(1.0));
    out.fragColor *= fast::clamp(((1.0 - _32.zoom) * 2.0) + 0.300000011920928955078125, 0.300000011920928955078125, 1.0);
    out.fragColor *= _32.daytimeAlpha;
    return out;
}

