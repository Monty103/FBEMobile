#version 330

layout(std140) uniform SpaceDustConstants
{
    vec2 letfTopMapPosition;
    vec2 pixelShift;
    vec2 backgroundCenter;
    vec2 platformOffset;
    vec2 resolution;
    float zoom;
    float daytimeAlpha;
    float time;
    float animationSpeed;
    float platformSpeed;
    float maxPlatformSpeedEstimate;
} _32;

uniform sampler2D noiseTexture;

in vec2 vUV;
layout(location = 0) out vec4 fragColor;

vec2 panningUV2(vec2 uv, float speedX, float speedY, float time1)
{
    vec2 uvDist = uv;
    uvDist.x -= ((_32.time / 1000.0) * speedX);
    uvDist.y -= (time1 / 10.0);
    return fract(uvDist);
}

float histogramSelect(float image, float position, float range)
{
    return 1.0 + (min(image - position, position - image) / range);
}

float histogramScan(float image, float position)
{
    return clamp(image - (1.0 - position), 0.0, 1.0);
}

void main()
{
    vec2 mapPosition = (_32.letfTopMapPosition + ((vUV * _32.resolution) / vec2(32.0 * _32.zoom))) * 32.0;
    mapPosition += _32.platformOffset;
    vec2 uv = mapPosition / vec2(1536.0);
    uv /= vec2(5.0);
    float maxSpeed = _32.maxPlatformSpeedEstimate;
    vec2 platformOffset1 = _32.platformOffset / vec2(3.0);
    float normalizedSpeed = _32.platformSpeed;
    float trueTime = 1.0 / (normalizedSpeed / (1.0 - _32.platformOffset.y));
    platformOffset1 = vec2(platformOffset1.x, platformOffset1.y - (_32.time / 1000.0));
    float speckSpeed = _32.platformOffset.y / 0.5;
    float speedAsPercent = clamp(normalizedSpeed / maxSpeed, 0.0, 1.0);
    float fadePeriod = 2.0;
    vec2 closeUV = uv * 4.0;
    vec2 midUV = (uv * 4.0) / vec2(0.5);
    vec2 closeUVDust = uv;
    vec2 midUVDust = uv / vec2(0.5);
    vec2 closeUVDx = dFdx(closeUV);
    vec2 closeUVDy = dFdy(closeUV);
    vec2 midUVDx = dFdx(midUV);
    vec2 midUVDy = dFdy(midUV);
    vec2 closeUVDustDx = dFdx(closeUVDust);
    vec2 closeUVDustDy = dFdy(closeUVDust);
    vec2 midUVDustDx = dFdx(midUVDust);
    vec2 midUVDustDy = dFdy(midUVDust);
    vec2 param = midUV;
    float param_1 = 0.0;
    float param_2 = speckSpeed * 0.5;
    float param_3 = (-platformOffset1.y) * 4.0;
    midUV = panningUV2(param, param_1, param_2, param_3);
    vec2 param_4 = closeUV;
    float param_5 = 0.0;
    float param_6 = speckSpeed;
    float param_7 = (-platformOffset1.y) * 4.0;
    vec2 panningCloseUV = panningUV2(param_4, param_5, param_6, param_7);
    closeUV = panningCloseUV;
    vec2 param_8 = midUVDust;
    float param_9 = 0.0;
    float param_10 = normalizedSpeed * 0.5;
    float param_11 = -platformOffset1.y;
    midUVDust = panningUV2(param_8, param_9, param_10, param_11);
    vec2 param_12 = closeUVDust;
    float param_13 = 0.0;
    float param_14 = normalizedSpeed;
    float param_15 = -platformOffset1.y;
    closeUVDust = panningUV2(param_12, param_13, param_14, param_15);
    float speckMask = textureGrad(noiseTexture, closeUV, closeUVDx, closeUVDy).w;
    float fadeMask = sin(platformOffset1.y / 2.0);
    float fadeTime = (fadeMask + 4.0) / 8.0;
    float param_16 = speckMask;
    float param_17 = fadeTime;
    float param_18 = 0.0500000007450580596923828125;
    float randomSpeckMask = clamp(histogramSelect(param_16, param_17, param_18), 0.0, 1.0);
    float param_19 = speckMask;
    float param_20 = fadeTime;
    float param_21 = 0.0500000007450580596923828125;
    float randomSpeckMask3 = clamp(histogramSelect(param_19, param_20, param_21), 0.0, 1.0);
    float closeDust = textureGrad(noiseTexture, closeUVDust, closeUVDustDx, closeUVDustDy).x * 0.5;
    float midDust = textureGrad(noiseTexture, midUVDust, midUVDustDx, midUVDustDy).x * 0.20000000298023223876953125;
    float param_22 = pow(textureGrad(noiseTexture, closeUV, closeUVDx, closeUVDy).y, 0.4544999897480010986328125);
    float param_23 = speedAsPercent;
    float closeTrail = clamp(histogramScan(param_22, param_23), 0.0, 1.0);
    float param_24 = pow(textureGrad(noiseTexture, midUV, midUVDx, midUVDy).y, 0.4544999897480010986328125);
    float param_25 = speedAsPercent * 0.75;
    float midTrail = histogramScan(param_24, param_25);
    float closeSpeck = textureGrad(noiseTexture, closeUV, closeUVDx, closeUVDy).z;
    float midSpeck = textureGrad(noiseTexture, midUV, midUVDx, midUVDy).z;
    vec3 mixDust = pow(clamp(mix(vec3(closeDust) * vec3(0.968599975109100341796875, 0.917599976062774658203125, 0.749000012874603271484375), vec3(midDust) * vec3(1.0, 1.0, 0.89999997615814208984375), vec3(0.5)), vec3(0.0), vec3(1.0)), vec3(0.681749999523162841796875));
    mixDust *= ((vec3(0.85490000247955322265625, 0.8471000194549560546875, 0.81959998607635498046875) * min(_32.zoom / 2.0, 0.5)) * 3.0);
    vec3 mixSpeck = (vec3(closeSpeck) * vec3(0.4783999919891357421875, 0.46270000934600830078125, 0.43529999256134033203125)) * (0.5 + (speedAsPercent * 0.5));
    mixSpeck = clamp(mix(mixSpeck, mixSpeck + (vec3(closeTrail) * vec3(0.894100010395050048828125, 0.858799993991851806640625, 0.780399978160858154296875)), vec3(1.0)) * vec3(randomSpeckMask), vec3(0.0), vec3(1.0)) * 0.5;
    vec3 mixFarSpeck = (vec3(midSpeck) * vec3(0.4941000044345855712890625, 0.474500000476837158203125, 0.4471000134944915771484375)) * (0.5 + (speedAsPercent * 0.5));
    mixFarSpeck = clamp(mix(mixFarSpeck, mixFarSpeck + (vec3(midTrail) * vec3(1.0)), vec3(1.0)) * vec3(randomSpeckMask3), vec3(0.0), vec3(1.0)) * 0.5;
    fragColor = pow(vec4((((mixSpeck + mixFarSpeck) * 2.0) + mixDust) * clamp(_32.zoom * 2.0, 0.300000011920928955078125, 0.800000011920928955078125), (clamp(mixSpeck + mixFarSpeck, vec3(0.0), vec3(1.0)) + (mixDust * 2.0)).x), vec4(1.0));
    fragColor *= clamp(((1.0 - _32.zoom) * 2.0) + 0.300000011920928955078125, 0.300000011920928955078125, 1.0);
    fragColor *= _32.daytimeAlpha;
}

