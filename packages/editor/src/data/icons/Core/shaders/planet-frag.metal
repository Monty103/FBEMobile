#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

// Implementation of the GLSL mod() function, which is slightly different than Metal fmod()
template<typename Tx, typename Ty>
inline Tx mod(Tx x, Ty y)
{
    return x - y * floor(x / y);
}

struct HeroCloud
{
    float4 positionAndSize;
    float4 lookupCoord;
    float rotation;
    uint projectionType;
    uint cloudType;
    float rotationBonus;
};

struct HeroCloud_1
{
    float4 positionAndSize;
    float4 lookupCoord;
    float rotation;
    uint projectionType;
    uint cloudType;
    float rotationBonus;
};

struct fsConstants
{
    float mapTick;
    float planetDistance;
    float atmosphereThickness;
    uint flags;
    float4 atmosphereColor;
    float4 specularColor;
    float4 lightColor;
    float4 lightDirection;
    float4 atmosphereRayLightColor1;
    float4 atmosphereRayLightColor2;
    float surfaceNormalIntensity;
    float cloudNormalIntensity;
    float specularIntensity;
    float cloudiness;
    float emissionScalar;
    float lightRadius;
    float lightIntensityContrast;
    float surfaceVerticalOffset;
    float cloudVerticalOffset;
    float cloudFlowIntensity;
    float cloudFlowSeconds;
    float cloudPanningBonus;
    float4 lookupCoordsSurface;
    float4 lookupCoordsNormal;
    float4 lookupCoordsReflectivity;
    float4 lookupCoordsEmission;
    float4 lookupCoordsGlobalCloud;
    float4 lookupCoordsGlobalCloudNormal;
    float4 lookupCoordsGlobalCloudFlow;
    float4x4 surfaceRotation;
    HeroCloud_1 heroClouds[4];
};

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float2 uv [[user(locn0)]];
};

static inline __attribute__((always_inline))
float3 cameraToSphere(thread const float2& screenUV, thread float2& sphereCenter, thread float& planetRadius2)
{
    float2 offset = screenUV - sphereCenter;
    float distSq = dot(offset, offset);
    if (distSq > planetRadius2)
    {
        return float3(0.0);
    }
    float z = sqrt(planetRadius2 - distSq);
    return float3(offset, z);
}

static inline __attribute__((always_inline))
float2 sphereNormalToUV(thread const float3& normal)
{
    float3 n = fast::normalize(normal);
    return float2(0.5 + (precise::atan2(n.x, n.z) / 6.28318023681640625), 0.5 - (asin(n.y) / 3.141590118408203125));
}

static inline __attribute__((always_inline))
float2 remap(thread const float2& uv, thread const float4& lookupCoords)
{
    return (uv * float2(lookupCoords.z, lookupCoords.w)) + float2(lookupCoords.x, lookupCoords.y);
}

static inline __attribute__((always_inline))
float4 sampleSphereTexture(texture2d<float> image, sampler imageSmplr, thread const float2& sphereUV, thread const float4& lookupCoords, thread float& PI)
{
    float2 uvDx = dfdx(sphereUV);
    float2 uvDy = dfdy(sphereUV);
    uvDx.x -= round(uvDx.x);
    uvDy.x -= round(uvDy.x);
    float latitudeScale = sin(fast::clamp(sphereUV.y, 0.0, 1.0) * PI);
    uvDx.x *= latitudeScale;
    uvDy.x *= latitudeScale;
    float2 lookupScale = float2(lookupCoords.z, lookupCoords.w);
    float2 param = sphereUV;
    float4 param_1 = lookupCoords;
    return image.sample(imageSmplr, remap(param, param_1), gradient2d(uvDx * lookupScale, uvDy * lookupScale));
}

static inline __attribute__((always_inline))
float3 rotateVector(thread const float3& v, thread const float& angle, thread const float3& axis)
{
    float cosAngle = cos(angle);
    float sinAngle = sin(angle);
    return ((v * cosAngle) + (cross(axis, v) * sinAngle)) + ((axis * dot(axis, v)) * (1.0 - cosAngle));
}

static inline __attribute__((always_inline))
float3 perturbNormal(thread const float3& normal, thread const float2& normalCol, thread const float& intensity)
{
    float3 param = normal;
    float param_1 = normalCol.x;
    float3 param_2 = float3(0.0, 1.0, 0.0);
    float3 perturbedNormal = rotateVector(param, param_1, param_2);
    float3 param_3 = perturbedNormal;
    float param_4 = normalCol.y;
    float3 param_5 = float3(1.0, 0.0, 0.0);
    perturbedNormal = rotateVector(param_3, param_4, param_5);
    return mix(normal, normal * perturbedNormal, float3(intensity));
}

static inline __attribute__((always_inline))
float clampedContrast(thread const float& inputValue, thread const float& factor, thread const float& curvature)
{
    return fast::clamp(powr(((inputValue - 0.5) * factor) + 0.5, curvature), 0.0, 1.0);
}

static inline __attribute__((always_inline))
float rangeOffset(thread const float& inputValue, thread const float& contrast)
{
    return ((fast::clamp(inputValue, 0.0, 1.0) - contrast) * 1.0) / (1.0 - contrast);
}

static inline __attribute__((always_inline))
float cheapContrast(thread const float& inputValue, thread const float& contrast)
{
    return ((fast::clamp(inputValue + contrast, 0.0, 1.0) - contrast) * 1.0) / (1.0 - contrast);
}

static inline __attribute__((always_inline))
float3 uvToSphereNormal(thread const float2& uv)
{
    float phi = ((uv.x - 0.5) * 2.0) * 3.141590118408203125;
    float theta = (0.5 - uv.y) * 3.141590118408203125;
    return float3(cos(theta) * sin(phi), sin(theta), cos(theta) * cos(phi));
}

static inline __attribute__((always_inline))
float2 sphereNormalToDecal(thread const float3& normal, thread const float3& decalDirection, thread const uint& projectionType)
{
    float3 n = fast::normalize(normal);
    float3 d = fast::normalize(decalDirection);
    bool flip = false;
    if (dot(n, d) > 0.0)
    {
        if ((projectionType == 2u) || (projectionType == 3u))
        {
            d = -d;
            flip = true;
        }
        else
        {
            return float2(-1.0);
        }
    }
    float3 tangent = fast::normalize(cross(d, float3(0.0, 1.0, 0.0)));
    if (length(tangent) < 0.001000000047497451305389404296875)
    {
        tangent = fast::normalize(cross(d, float3(1.0, 0.0, 0.0)));
    }
    float3 bitangent = cross(d, tangent);
    float u = dot(n, tangent);
    float v = dot(n, bitangent);
    return float2(u, v) * (((projectionType == 3u) && flip) ? (-1.0) : 1.0);
}

static inline __attribute__((always_inline))
float2 cloudRemap(thread const float2& uv, thread const float2& size, thread const float& angle)
{
    float2 rotUV = float2((uv.x * cos(angle)) - (uv.y * sin(angle)), (uv.x * sin(angle)) + (uv.y * cos(angle)));
    float2 diff = abs(rotUV);
    float2 scale = size * 2.0;
    bool _434 = diff.x < size.x;
    bool _442;
    if (_434)
    {
        _442 = diff.y < size.y;
    }
    else
    {
        _442 = _434;
    }
    if (_442)
    {
        return (rotUV / scale) + float2(0.5);
    }
    return float2(-10.0);
}

static inline __attribute__((always_inline))
float4 drawHeroCloud(thread const float3& normal, thread const HeroCloud& heroCloud, constant fsConstants& _100, texture2d<float> heroCloudTexture1, sampler heroCloudTexture1Smplr, texture2d<float> heroCloudTexture2, sampler heroCloudTexture2Smplr, texture2d<float> heroCloudTexture3, sampler heroCloudTexture3Smplr)
{
    float2 cloudPosition = heroCloud.positionAndSize.xy;
    float2 cloudSize = heroCloud.positionAndSize.zw;
    if (heroCloud.projectionType == 0u)
    {
        return float4(0.0);
    }
    float2 param = cloudPosition;
    float3 cloudNormal = uvToSphereNormal(param);
    float3 param_1 = normal;
    float3 param_2 = cloudNormal;
    uint param_3 = heroCloud.projectionType;
    float2 sphereUVClouds = sphereNormalToDecal(param_1, param_2, param_3);
    float2 param_4 = sphereUVClouds;
    float2 param_5 = cloudSize;
    float param_6 = (_100.mapTick * heroCloud.rotation) + heroCloud.rotationBonus;
    float2 cloudsColorUV = cloudRemap(param_4, param_5, param_6);
    if (cloudsColorUV.x == (-10.0))
    {
        return float4(0.0);
    }
    if (heroCloud.cloudType == 1u)
    {
        float2 param_7 = cloudsColorUV;
        float4 param_8 = heroCloud.lookupCoord;
        return heroCloudTexture1.sample(heroCloudTexture1Smplr, remap(param_7, param_8));
    }
    else
    {
        if (heroCloud.cloudType == 2u)
        {
            float2 param_9 = cloudsColorUV;
            float4 param_10 = heroCloud.lookupCoord;
            return heroCloudTexture2.sample(heroCloudTexture2Smplr, remap(param_9, param_10));
        }
        else
        {
            if (heroCloud.cloudType == 3u)
            {
                float2 param_11 = cloudsColorUV;
                float4 param_12 = heroCloud.lookupCoord;
                return heroCloudTexture3.sample(heroCloudTexture3Smplr, remap(param_11, param_12));
            }
        }
    }
    return float4(0.0);
}

static inline __attribute__((always_inline))
float fresnel(thread const float3& inputNormal, thread const float& amount)
{
    return powr(1.0 - fast::clamp(dot(fast::normalize(inputNormal), float3(0.0, 0.0, 1.0)), 0.0, 1.0), amount);
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsConstants& _100 [[buffer(0)]], texture2d<float> surfaceTexture [[texture(0)]], texture2d<float> normalTexture [[texture(1)]], texture2d<float> reflectivityTexture [[texture(2)]], texture2d<float> emissionTexture [[texture(3)]], texture2d<float> globalCloudTexture [[texture(4)]], texture2d<float> globalCloudNormalTexture [[texture(5)]], texture2d<float> globalCloudFlowTexture [[texture(6)]], texture2d<float> heroCloudTexture1 [[texture(7)]], texture2d<float> heroCloudTexture2 [[texture(8)]], texture2d<float> heroCloudTexture3 [[texture(9)]], sampler surfaceTextureSmplr [[sampler(0)]], sampler normalTextureSmplr [[sampler(1)]], sampler reflectivityTextureSmplr [[sampler(2)]], sampler emissionTextureSmplr [[sampler(3)]], sampler globalCloudTextureSmplr [[sampler(4)]], sampler globalCloudNormalTextureSmplr [[sampler(5)]], sampler globalCloudFlowTextureSmplr [[sampler(6)]], sampler heroCloudTexture1Smplr [[sampler(7)]], sampler heroCloudTexture2Smplr [[sampler(8)]], sampler heroCloudTexture3Smplr [[sampler(9)]])
{
    main0_out out = {};
    float3 lightDir = fast::normalize(_100.lightDirection.xyz);
    float2 sphereCenter = float2(0.5);
    float planetRadius = 0.5 - _100.atmosphereThickness;
    float atmosphereRadius = _100.atmosphereThickness;
    float planetRadius2 = planetRadius * planetRadius;
    bool emissionScalesWithShadow = (_100.flags & 1u) != 0u;
    bool heroCloudsAreEmissive = (_100.flags & 2u) != 0u;
    float PI = 3.1415927410125732421875;
    float adjustedTime = _100.mapTick / 60.0;
    float3 lightDirWithRadius = lightDir * _100.lightRadius;
    float2 screenUV = in.uv;
    float2 param = screenUV;
    float3 normal = cameraToSphere(param, sphereCenter, planetRadius2);
    if (all(normal == float3(0.0)))
    {
        discard_fragment();
    }
    float3 sphereNormal = (_100.surfaceRotation * float4(normal, 0.0)).xyz;
    float3 param_1 = sphereNormal;
    float2 sphereUV = sphereNormalToUV(param_1);
    float2 param_2 = sphereUV;
    float4 param_3 = _100.lookupCoordsSurface;
    float4 surfaceColor = sampleSphereTexture(surfaceTexture, surfaceTextureSmplr, param_2, param_3, PI);
    float2 param_4 = sphereUV;
    float4 param_5 = _100.lookupCoordsEmission;
    float3 emissionColor = sampleSphereTexture(emissionTexture, emissionTextureSmplr, param_4, param_5, PI).xyz;
    float2 param_6 = sphereUV;
    float4 param_7 = _100.lookupCoordsNormal;
    float2 normalCol = sampleSphereTexture(normalTexture, normalTextureSmplr, param_6, param_7, PI).xy;
    float3 param_8 = normal;
    float2 param_9 = normalCol;
    float param_10 = _100.surfaceNormalIntensity;
    float3 surfaceNormal = perturbNormal(param_8, param_9, param_10);
    float lightIntensitySmooth = dot(normal, lightDirWithRadius);
    float lightIntensitySurface = dot(surfaceNormal, lightDirWithRadius);
    float param_11 = lightIntensitySurface;
    float param_12 = _100.lightIntensityContrast;
    float param_13 = 1.0;
    lightIntensitySurface = fast::clamp(clampedContrast(param_11, param_12, param_13), 0.100000001490116119384765625, 1.0);
    float param_14 = lightIntensitySmooth;
    float param_15 = _100.lightIntensityContrast;
    float param_16 = 1.0;
    lightIntensitySmooth = fast::clamp(clampedContrast(param_14, param_15, param_16), 0.100000001490116119384765625, 1.0);
    float3 reflectionDir = (normal * (2.0 * dot(surfaceNormal, lightDir))) - lightDir;
    float param_17 = dot(reflectionDir, -fast::normalize(surfaceNormal)) * 1.65999996662139892578125;
    float param_18 = 0.800000011920928955078125;
    float specularAngle = fast::clamp(rangeOffset(param_17, param_18), 0.0, 1.0);
    float2 param_19 = sphereUV;
    float4 param_20 = _100.lookupCoordsReflectivity;
    float reflectivityCol = sampleSphereTexture(reflectivityTexture, reflectivityTextureSmplr, param_19, param_20, PI).x;
    float param_21 = specularAngle;
    float param_22 = fast::max(1.0 - powr(_100.lightRadius / 6.0, 2.0), 0.5);
    float specularWithDistance = rangeOffset(param_21, param_22);
    float lightIntensitySpecular = fast::clamp((specularWithDistance * reflectivityCol) * _100.specularIntensity, 0.0, 1.0);
    float3 lightIntensitySurfaceV3 = float3(lightIntensitySurface) * _100.lightColor.xyz;
    float3 atmosphereRayLightColor = mix(_100.atmosphereRayLightColor1.xyz * 10.0, _100.atmosphereRayLightColor2.xyz * 10.0, lightIntensitySurfaceV3);
    lightIntensitySurfaceV3 *= mix(lightIntensitySurfaceV3, lightIntensitySurfaceV3 * atmosphereRayLightColor, float3(1.0) - lightIntensitySurfaceV3);
    float param_23 = dot(normal, float3(0.0, 0.0, 1.0)) - _100.surfaceVerticalOffset;
    float param_24 = 0.9900000095367431640625;
    float surfaceAtmosphericFresnel = fast::clamp(cheapContrast(param_23, param_24), 0.0, 1.0);
    float param_25 = dot(normal, float3(0.0, 0.0, 1.0)) - _100.cloudVerticalOffset;
    float param_26 = 0.949999988079071044921875;
    float cloudAtmosphericFresnel = fast::clamp(cheapContrast(param_25, param_26), 0.0, 1.0);
    surfaceColor = fast::clamp(surfaceColor * surfaceAtmosphericFresnel, float4(0.0), float4(1.0));
    float3 lightIntensitySpecularV3 = float3(((_100.specularColor * lightIntensitySpecular) * _100.lightColor).xyz);
    float4 _845 = surfaceColor;
    float3 _847 = _845.xyz + lightIntensitySpecularV3;
    surfaceColor.x = _847.x;
    surfaceColor.y = _847.y;
    surfaceColor.z = _847.z;
    float4 _855 = surfaceColor;
    float3 _857 = _855.xyz * lightIntensitySurfaceV3;
    surfaceColor.x = _857.x;
    surfaceColor.y = _857.y;
    surfaceColor.z = _857.z;
    float4 globalCloudColor = float4(0.0);
    float3 globalCloudNormal = float3(0.0, 0.0, 1.0);
    float2 cloudUV = sphereUV;
    cloudUV.x = mod(cloudUV.x + _100.cloudPanningBonus, 1.0);
    float2 param_27 = cloudUV;
    float3 cloudNormal = uvToSphereNormal(param_27);
    float2 param_28 = cloudUV;
    float4 param_29 = _100.lookupCoordsGlobalCloudFlow;
    float2 trueFlowMapData = sampleSphereTexture(globalCloudFlowTexture, globalCloudFlowTextureSmplr, param_28, param_29, PI).xy;
    float cloudProgressA = mod(adjustedTime, _100.cloudFlowSeconds) / _100.cloudFlowSeconds;
    float cloudProgressB = mod(adjustedTime + (_100.cloudFlowSeconds / 2.0), _100.cloudFlowSeconds) / _100.cloudFlowSeconds;
    float2 flowShiftA = (((trueFlowMapData * 2.0) - float2(1.0)) * cloudProgressA) * _100.cloudFlowIntensity;
    float2 flowShiftB = (((trueFlowMapData * 2.0) - float2(1.0)) * cloudProgressB) * _100.cloudFlowIntensity;
    float3 right = fast::normalize(cross(cloudNormal, float3(0.0, 1.0, 0.0)));
    float3 param_30 = cloudNormal;
    float param_31 = -flowShiftA.y;
    float3 param_32 = right;
    float3 shiftedGlobalCloudNormalA = fast::normalize(rotateVector(param_30, param_31, param_32));
    float3 param_33 = cloudNormal;
    float param_34 = -flowShiftB.y;
    float3 param_35 = right;
    float3 shiftedGlobalCloudNormalB = fast::normalize(rotateVector(param_33, param_34, param_35));
    float3 up = fast::normalize(cross(cloudNormal, right));
    float3 param_36 = shiftedGlobalCloudNormalA;
    float param_37 = flowShiftA.x;
    float3 param_38 = up;
    shiftedGlobalCloudNormalA = fast::normalize(rotateVector(param_36, param_37, param_38));
    float3 param_39 = shiftedGlobalCloudNormalB;
    float param_40 = flowShiftB.x;
    float3 param_41 = up;
    shiftedGlobalCloudNormalB = fast::normalize(rotateVector(param_39, param_40, param_41));
    float3 param_42 = shiftedGlobalCloudNormalA;
    float2 shiftedCloudUVA = sphereNormalToUV(param_42);
    float3 param_43 = shiftedGlobalCloudNormalB;
    float2 shiftedCloudUVB = sphereNormalToUV(param_43);
    float2 param_44 = shiftedCloudUVA;
    float4 param_45 = _100.lookupCoordsGlobalCloud;
    float4 shiftedCloudDataA = sampleSphereTexture(globalCloudTexture, globalCloudTextureSmplr, param_44, param_45, PI);
    float2 param_46 = shiftedCloudUVB;
    float4 param_47 = _100.lookupCoordsGlobalCloud;
    float4 shiftedCloudDataB = sampleSphereTexture(globalCloudTexture, globalCloudTextureSmplr, param_46, param_47, PI);
    float2 param_48 = shiftedCloudUVA;
    float4 param_49 = _100.lookupCoordsGlobalCloudNormal;
    float2 shiftedCloudNormalDataA = sampleSphereTexture(globalCloudNormalTexture, globalCloudNormalTextureSmplr, param_48, param_49, PI).xy;
    float2 param_50 = shiftedCloudUVB;
    float4 param_51 = _100.lookupCoordsGlobalCloudNormal;
    float2 shiftedCloudNormalDataB = sampleSphereTexture(globalCloudNormalTexture, globalCloudNormalTextureSmplr, param_50, param_51, PI).xy;
    float blendAB = 0.5 + (0.5 * cos((PI * 2.0) * cloudProgressA));
    globalCloudColor = mix(shiftedCloudDataA, shiftedCloudDataB, float4(blendAB));
    float cloudiness = fast::clamp(1.0 - _100.cloudiness, 0.0, 1.0);
    float param_52 = globalCloudColor.w;
    float param_53 = cloudiness;
    globalCloudColor.w = fast::clamp(rangeOffset(param_52, param_53), 0.0, 1.0);
    float2 globalCloudNormalData = mix(shiftedCloudNormalDataA, shiftedCloudNormalDataB, float2(blendAB));
    float3 param_54 = sphereNormal;
    float2 param_55 = globalCloudNormalData;
    float param_56 = _100.cloudNormalIntensity;
    globalCloudNormal = perturbNormal(param_54, param_55, param_56);
    float4 _1066 = globalCloudColor;
    float3 _1068 = _1066.xyz * fast::clamp(cloudAtmosphericFresnel, 0.0, 1.0);
    globalCloudColor.x = _1068.x;
    globalCloudColor.y = _1068.y;
    globalCloudColor.z = _1068.z;
    float4 heroCloudColor = float4(0.0);
    float3 param_57 = sphereNormal;
    HeroCloud param_58;
    param_58.positionAndSize = _100.heroClouds[0].positionAndSize;
    param_58.lookupCoord = _100.heroClouds[0].lookupCoord;
    param_58.rotation = _100.heroClouds[0].rotation;
    param_58.projectionType = _100.heroClouds[0].projectionType;
    param_58.cloudType = _100.heroClouds[0].cloudType;
    param_58.rotationBonus = _100.heroClouds[0].rotationBonus;
    float4 heroCloudColor1 = drawHeroCloud(param_57, param_58, _100, heroCloudTexture1, heroCloudTexture1Smplr, heroCloudTexture2, heroCloudTexture2Smplr, heroCloudTexture3, heroCloudTexture3Smplr);
    float3 param_59 = sphereNormal;
    HeroCloud param_60;
    param_60.positionAndSize = _100.heroClouds[1].positionAndSize;
    param_60.lookupCoord = _100.heroClouds[1].lookupCoord;
    param_60.rotation = _100.heroClouds[1].rotation;
    param_60.projectionType = _100.heroClouds[1].projectionType;
    param_60.cloudType = _100.heroClouds[1].cloudType;
    param_60.rotationBonus = _100.heroClouds[1].rotationBonus;
    float4 heroCloudColor2 = drawHeroCloud(param_59, param_60, _100, heroCloudTexture1, heroCloudTexture1Smplr, heroCloudTexture2, heroCloudTexture2Smplr, heroCloudTexture3, heroCloudTexture3Smplr);
    float3 param_61 = sphereNormal;
    HeroCloud param_62;
    param_62.positionAndSize = _100.heroClouds[2].positionAndSize;
    param_62.lookupCoord = _100.heroClouds[2].lookupCoord;
    param_62.rotation = _100.heroClouds[2].rotation;
    param_62.projectionType = _100.heroClouds[2].projectionType;
    param_62.cloudType = _100.heroClouds[2].cloudType;
    param_62.rotationBonus = _100.heroClouds[2].rotationBonus;
    float4 heroCloudColor3 = drawHeroCloud(param_61, param_62, _100, heroCloudTexture1, heroCloudTexture1Smplr, heroCloudTexture2, heroCloudTexture2Smplr, heroCloudTexture3, heroCloudTexture3Smplr);
    float3 param_63 = sphereNormal;
    HeroCloud param_64;
    param_64.positionAndSize = _100.heroClouds[3].positionAndSize;
    param_64.lookupCoord = _100.heroClouds[3].lookupCoord;
    param_64.rotation = _100.heroClouds[3].rotation;
    param_64.projectionType = _100.heroClouds[3].projectionType;
    param_64.cloudType = _100.heroClouds[3].cloudType;
    param_64.rotationBonus = _100.heroClouds[3].rotationBonus;
    float4 heroCloudColor4 = drawHeroCloud(param_63, param_64, _100, heroCloudTexture1, heroCloudTexture1Smplr, heroCloudTexture2, heroCloudTexture2Smplr, heroCloudTexture3, heroCloudTexture3Smplr);
    float3 heroCloudColorRGB = fast::max(fast::max(heroCloudColor1.xyz, heroCloudColor2.xyz), fast::max(heroCloudColor3.xyz, heroCloudColor4.xyz));
    heroCloudColorRGB *= fast::clamp(cloudAtmosphericFresnel, 0.0, 1.0);
    float heroCloudColorA = fast::clamp(((heroCloudColor1.w + heroCloudColor2.w) + heroCloudColor3.w) + heroCloudColor4.w, 0.0, 1.0);
    heroCloudColor = float4(heroCloudColorRGB, heroCloudColorA);
    globalCloudColor = mix(globalCloudColor, heroCloudColor, float4(fast::clamp(heroCloudColor.w, 0.0, 1.0)));
    globalCloudNormal = mix(globalCloudNormal, sphereNormal, float3(fast::clamp(heroCloudColor.w, 0.0, 1.0)));
    emissionColor += (((heroCloudColor.xyz * heroCloudColor.w) * cloudAtmosphericFresnel) * float(heroCloudsAreEmissive));
    float lightIntensityClouds = dot(globalCloudNormal, lightDir);
    lightIntensityClouds = powr(lightIntensityClouds + 0.5, 4.0);
    float4 _1223 = globalCloudColor;
    float4 _1225 = globalCloudColor;
    float3 _1237 = mix(_1223.xyz, (_1225.xyz * 1.5) * _100.lightColor.xyz, float3(fast::clamp(lightIntensityClouds * 2.0, 0.0, 1.0)));
    globalCloudColor.x = _1237.x;
    globalCloudColor.y = _1237.y;
    globalCloudColor.z = _1237.z;
    out.fragColor = surfaceColor;
    float4 _1247 = out.fragColor;
    float3 _1257 = mix(_1247.xyz, globalCloudColor.xyz * lightIntensitySmooth, float3(fast::clamp(globalCloudColor.w, 0.0, 1.0)));
    out.fragColor.x = _1257.x;
    out.fragColor.y = _1257.y;
    out.fragColor.z = _1257.z;
    float3 param_65 = normal;
    float param_66 = 2.0;
    out.fragColor = mix(out.fragColor, float4((_100.atmosphereColor.xyz * 10.0) * lightIntensitySurfaceV3, 1.0), fast::clamp((float4(lightIntensitySmooth) * (fresnel(param_65, param_66) + 0.100000001490116119384765625)) * (_100.atmosphereColor.w * 10.0), float4(0.0), float4(1.0)));
    float3 param_67 = normal - float3(0.0, 0.0, 0.100000001490116119384765625);
    float param_68 = 2.0;
    emissionColor = ((emissionColor * _100.emissionScalar) * (1.0 - fresnel(param_67, param_68))) * (1.0 - (lightIntensitySurface * 0.60000002384185791015625));
    emissionColor = mix(float3(0.0), emissionColor, float3(surfaceAtmosphericFresnel));
    float _1328;
    if (emissionScalesWithShadow)
    {
        _1328 = 1.0 - lightIntensitySurface;
    }
    else
    {
        _1328 = 1.0;
    }
    float4 _1337 = out.fragColor;
    float3 _1339 = _1337.xyz + mix(float3(0.0), mix(emissionColor, emissionColor * float3(0.4587999880313873291015625, 0.4979999959468841552734375, 0.533299982547760009765625), float3(fast::clamp(globalCloudColor.w + 0.100000001490116119384765625, 0.0, 1.0))), float3(_1328));
    out.fragColor.x = _1339.x;
    out.fragColor.y = _1339.y;
    out.fragColor.z = _1339.z;
    float distanceFade = fast::clamp(1.0499999523162841796875 - (abs(_100.planetDistance) / 100.0), 0.0, 1.0);
    out.fragColor *= float4(float3(distanceFade), fast::clamp(powr(distanceFade * 1.5, 0.20000000298023223876953125), 0.0, 1.0));
    float param_69 = dot(normal, float3(0.0, 0.0, 1.0));
    float param_70 = 0.89999997615814208984375;
    out.fragColor *= cheapContrast(param_69, param_70);
    return out;
}

