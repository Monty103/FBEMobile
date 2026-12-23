#version 330

struct HeroCloud
{
    vec4 positionAndSize;
    vec4 lookupCoord;
    float rotation;
    uint projectionType;
    uint cloudType;
    float rotationBonus;
};

layout(std140) uniform fsConstants
{
    float mapTick;
    float planetDistance;
    float atmosphereThickness;
    uint flags;
    vec4 atmosphereColor;
    vec4 specularColor;
    vec4 lightColor;
    vec4 lightDirection;
    vec4 atmosphereRayLightColor1;
    vec4 atmosphereRayLightColor2;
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
    vec4 lookupCoordsSurface;
    vec4 lookupCoordsNormal;
    vec4 lookupCoordsReflectivity;
    vec4 lookupCoordsEmission;
    vec4 lookupCoordsGlobalCloud;
    vec4 lookupCoordsGlobalCloudNormal;
    vec4 lookupCoordsGlobalCloudFlow;
    mat4 surfaceRotation;
    HeroCloud heroClouds[4];
} _100;

uniform sampler2D heroCloudTexture1;
uniform sampler2D heroCloudTexture2;
uniform sampler2D heroCloudTexture3;
uniform sampler2D surfaceTexture;
uniform sampler2D emissionTexture;
uniform sampler2D normalTexture;
uniform sampler2D reflectivityTexture;
uniform sampler2D globalCloudFlowTexture;
uniform sampler2D globalCloudTexture;
uniform sampler2D globalCloudNormalTexture;

in vec2 uv;
layout(location = 0) out vec4 fragColor;
in float vExtra;
vec3 lightDir;
vec2 sphereCenter;
float planetRadius;
float atmosphereRadius;
float planetRadius2;
bool emissionScalesWithShadow;
bool heroCloudsAreEmissive;
float PI;
float adjustedTime;
vec3 lightDirWithRadius;

vec3 cameraToSphere(vec2 screenUV)
{
    vec2 offset = screenUV - sphereCenter;
    float distSq = dot(offset, offset);
    if (distSq > planetRadius2)
    {
        return vec3(0.0);
    }
    float z = sqrt(planetRadius2 - distSq);
    return vec3(offset, z);
}

vec2 sphereNormalToUV(vec3 normal)
{
    vec3 n = normalize(normal);
    return vec2(0.5 + (atan(n.x, n.z) / 6.28318023681640625), 0.5 - (asin(n.y) / 3.141590118408203125));
}

vec2 remap(vec2 uv_1, vec4 lookupCoords)
{
    return (uv_1 * vec2(lookupCoords.z, lookupCoords.w)) + vec2(lookupCoords.x, lookupCoords.y);
}

vec4 sampleSphereTexture(sampler2D image, vec2 sphereUV, vec4 lookupCoords)
{
    vec2 uvDx = dFdx(sphereUV);
    vec2 uvDy = dFdy(sphereUV);
    uvDx.x -= round(uvDx.x);
    uvDy.x -= round(uvDy.x);
    float latitudeScale = sin(clamp(sphereUV.y, 0.0, 1.0) * PI);
    uvDx.x *= latitudeScale;
    uvDy.x *= latitudeScale;
    vec2 lookupScale = vec2(lookupCoords.z, lookupCoords.w);
    vec2 param = sphereUV;
    vec4 param_1 = lookupCoords;
    return textureGrad(image, remap(param, param_1), uvDx * lookupScale, uvDy * lookupScale);
}

vec3 rotateVector(vec3 v, float angle, vec3 axis)
{
    float cosAngle = cos(angle);
    float sinAngle = sin(angle);
    return ((v * cosAngle) + (cross(axis, v) * sinAngle)) + ((axis * dot(axis, v)) * (1.0 - cosAngle));
}

vec3 perturbNormal(vec3 normal, vec2 normalCol, float intensity)
{
    vec3 param = normal;
    float param_1 = normalCol.x;
    vec3 param_2 = vec3(0.0, 1.0, 0.0);
    vec3 perturbedNormal = rotateVector(param, param_1, param_2);
    vec3 param_3 = perturbedNormal;
    float param_4 = normalCol.y;
    vec3 param_5 = vec3(1.0, 0.0, 0.0);
    perturbedNormal = rotateVector(param_3, param_4, param_5);
    return mix(normal, normal * perturbedNormal, vec3(intensity));
}

float clampedContrast(float inputValue, float factor, float curvature)
{
    return clamp(pow(((inputValue - 0.5) * factor) + 0.5, curvature), 0.0, 1.0);
}

float rangeOffset(float inputValue, float contrast)
{
    return ((clamp(inputValue, 0.0, 1.0) - contrast) * 1.0) / (1.0 - contrast);
}

float cheapContrast(float inputValue, float contrast)
{
    return ((clamp(inputValue + contrast, 0.0, 1.0) - contrast) * 1.0) / (1.0 - contrast);
}

vec3 uvToSphereNormal(vec2 uv_1)
{
    float phi = ((uv_1.x - 0.5) * 2.0) * 3.141590118408203125;
    float theta = (0.5 - uv_1.y) * 3.141590118408203125;
    return vec3(cos(theta) * sin(phi), sin(theta), cos(theta) * cos(phi));
}

vec2 sphereNormalToDecal(vec3 normal, vec3 decalDirection, uint projectionType)
{
    vec3 n = normalize(normal);
    vec3 d = normalize(decalDirection);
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
            return vec2(-1.0);
        }
    }
    vec3 tangent = normalize(cross(d, vec3(0.0, 1.0, 0.0)));
    if (length(tangent) < 0.001000000047497451305389404296875)
    {
        tangent = normalize(cross(d, vec3(1.0, 0.0, 0.0)));
    }
    vec3 bitangent = cross(d, tangent);
    float u = dot(n, tangent);
    float v = dot(n, bitangent);
    return vec2(u, v) * (((projectionType == 3u) && flip) ? (-1.0) : 1.0);
}

vec2 cloudRemap(vec2 uv_1, vec2 size, float angle)
{
    vec2 rotUV = vec2((uv_1.x * cos(angle)) - (uv_1.y * sin(angle)), (uv_1.x * sin(angle)) + (uv_1.y * cos(angle)));
    vec2 diff = abs(rotUV);
    vec2 scale = size * 2.0;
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
        return (rotUV / scale) + vec2(0.5);
    }
    return vec2(-10.0);
}

vec4 drawHeroCloud(vec3 normal, HeroCloud heroCloud)
{
    vec2 cloudPosition = heroCloud.positionAndSize.xy;
    vec2 cloudSize = heroCloud.positionAndSize.zw;
    if (heroCloud.projectionType == 0u)
    {
        return vec4(0.0);
    }
    vec2 param = cloudPosition;
    vec3 cloudNormal = uvToSphereNormal(param);
    vec3 param_1 = normal;
    vec3 param_2 = cloudNormal;
    uint param_3 = heroCloud.projectionType;
    vec2 sphereUVClouds = sphereNormalToDecal(param_1, param_2, param_3);
    vec2 param_4 = sphereUVClouds;
    vec2 param_5 = cloudSize;
    float param_6 = (_100.mapTick * heroCloud.rotation) + heroCloud.rotationBonus;
    vec2 cloudsColorUV = cloudRemap(param_4, param_5, param_6);
    if (cloudsColorUV.x == (-10.0))
    {
        return vec4(0.0);
    }
    if (heroCloud.cloudType == 1u)
    {
        vec2 param_7 = cloudsColorUV;
        vec4 param_8 = heroCloud.lookupCoord;
        return texture(heroCloudTexture1, remap(param_7, param_8));
    }
    else
    {
        if (heroCloud.cloudType == 2u)
        {
            vec2 param_9 = cloudsColorUV;
            vec4 param_10 = heroCloud.lookupCoord;
            return texture(heroCloudTexture2, remap(param_9, param_10));
        }
        else
        {
            if (heroCloud.cloudType == 3u)
            {
                vec2 param_11 = cloudsColorUV;
                vec4 param_12 = heroCloud.lookupCoord;
                return texture(heroCloudTexture3, remap(param_11, param_12));
            }
        }
    }
    return vec4(0.0);
}

float fresnel(vec3 inputNormal, float amount)
{
    return pow(1.0 - clamp(dot(normalize(inputNormal), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), amount);
}

void main()
{
    lightDir = normalize(_100.lightDirection.xyz);
    sphereCenter = vec2(0.5);
    planetRadius = 0.5 - _100.atmosphereThickness;
    atmosphereRadius = _100.atmosphereThickness;
    planetRadius2 = planetRadius * planetRadius;
    emissionScalesWithShadow = (_100.flags & 1u) != 0u;
    heroCloudsAreEmissive = (_100.flags & 2u) != 0u;
    PI = 3.1415927410125732421875;
    adjustedTime = _100.mapTick / 60.0;
    lightDirWithRadius = lightDir * _100.lightRadius;
    vec2 screenUV = uv;
    vec2 param = screenUV;
    vec3 normal = cameraToSphere(param);
    if (all(equal(normal, vec3(0.0))))
    {
        discard;
    }
    vec3 sphereNormal = (_100.surfaceRotation * vec4(normal, 0.0)).xyz;
    vec3 param_1 = sphereNormal;
    vec2 sphereUV = sphereNormalToUV(param_1);
    vec2 param_2 = sphereUV;
    vec4 param_3 = _100.lookupCoordsSurface;
    vec4 surfaceColor = sampleSphereTexture(surfaceTexture, param_2, param_3);
    vec2 param_4 = sphereUV;
    vec4 param_5 = _100.lookupCoordsEmission;
    vec3 emissionColor = sampleSphereTexture(emissionTexture, param_4, param_5).xyz;
    vec2 param_6 = sphereUV;
    vec4 param_7 = _100.lookupCoordsNormal;
    vec2 normalCol = sampleSphereTexture(normalTexture, param_6, param_7).xy;
    vec3 param_8 = normal;
    vec2 param_9 = normalCol;
    float param_10 = _100.surfaceNormalIntensity;
    vec3 surfaceNormal = perturbNormal(param_8, param_9, param_10);
    float lightIntensitySmooth = dot(normal, lightDirWithRadius);
    float lightIntensitySurface = dot(surfaceNormal, lightDirWithRadius);
    float param_11 = lightIntensitySurface;
    float param_12 = _100.lightIntensityContrast;
    float param_13 = 1.0;
    lightIntensitySurface = clamp(clampedContrast(param_11, param_12, param_13), 0.100000001490116119384765625, 1.0);
    float param_14 = lightIntensitySmooth;
    float param_15 = _100.lightIntensityContrast;
    float param_16 = 1.0;
    lightIntensitySmooth = clamp(clampedContrast(param_14, param_15, param_16), 0.100000001490116119384765625, 1.0);
    vec3 reflectionDir = (normal * (2.0 * dot(surfaceNormal, lightDir))) - lightDir;
    float param_17 = dot(reflectionDir, -normalize(surfaceNormal)) * 1.65999996662139892578125;
    float param_18 = 0.800000011920928955078125;
    float specularAngle = clamp(rangeOffset(param_17, param_18), 0.0, 1.0);
    vec2 param_19 = sphereUV;
    vec4 param_20 = _100.lookupCoordsReflectivity;
    float reflectivityCol = sampleSphereTexture(reflectivityTexture, param_19, param_20).x;
    float param_21 = specularAngle;
    float param_22 = max(1.0 - pow(_100.lightRadius / 6.0, 2.0), 0.5);
    float specularWithDistance = rangeOffset(param_21, param_22);
    float lightIntensitySpecular = clamp((specularWithDistance * reflectivityCol) * _100.specularIntensity, 0.0, 1.0);
    vec3 lightIntensitySurfaceV3 = vec3(lightIntensitySurface) * _100.lightColor.xyz;
    vec3 atmosphereRayLightColor = mix(_100.atmosphereRayLightColor1.xyz * 10.0, _100.atmosphereRayLightColor2.xyz * 10.0, lightIntensitySurfaceV3);
    lightIntensitySurfaceV3 *= mix(lightIntensitySurfaceV3, lightIntensitySurfaceV3 * atmosphereRayLightColor, vec3(1.0) - lightIntensitySurfaceV3);
    float param_23 = dot(normal, vec3(0.0, 0.0, 1.0)) - _100.surfaceVerticalOffset;
    float param_24 = 0.9900000095367431640625;
    float surfaceAtmosphericFresnel = clamp(cheapContrast(param_23, param_24), 0.0, 1.0);
    float param_25 = dot(normal, vec3(0.0, 0.0, 1.0)) - _100.cloudVerticalOffset;
    float param_26 = 0.949999988079071044921875;
    float cloudAtmosphericFresnel = clamp(cheapContrast(param_25, param_26), 0.0, 1.0);
    surfaceColor = clamp(surfaceColor * surfaceAtmosphericFresnel, vec4(0.0), vec4(1.0));
    vec3 lightIntensitySpecularV3 = vec3(((_100.specularColor * lightIntensitySpecular) * _100.lightColor).xyz);
    vec4 _845 = surfaceColor;
    vec3 _847 = _845.xyz + lightIntensitySpecularV3;
    surfaceColor.x = _847.x;
    surfaceColor.y = _847.y;
    surfaceColor.z = _847.z;
    vec4 _855 = surfaceColor;
    vec3 _857 = _855.xyz * lightIntensitySurfaceV3;
    surfaceColor.x = _857.x;
    surfaceColor.y = _857.y;
    surfaceColor.z = _857.z;
    vec4 globalCloudColor = vec4(0.0);
    vec3 globalCloudNormal = vec3(0.0, 0.0, 1.0);
    vec2 cloudUV = sphereUV;
    cloudUV.x = mod(cloudUV.x + _100.cloudPanningBonus, 1.0);
    vec2 param_27 = cloudUV;
    vec3 cloudNormal = uvToSphereNormal(param_27);
    vec2 param_28 = cloudUV;
    vec4 param_29 = _100.lookupCoordsGlobalCloudFlow;
    vec2 trueFlowMapData = sampleSphereTexture(globalCloudFlowTexture, param_28, param_29).xy;
    float cloudProgressA = mod(adjustedTime, _100.cloudFlowSeconds) / _100.cloudFlowSeconds;
    float cloudProgressB = mod(adjustedTime + (_100.cloudFlowSeconds / 2.0), _100.cloudFlowSeconds) / _100.cloudFlowSeconds;
    vec2 flowShiftA = (((trueFlowMapData * 2.0) - vec2(1.0)) * cloudProgressA) * _100.cloudFlowIntensity;
    vec2 flowShiftB = (((trueFlowMapData * 2.0) - vec2(1.0)) * cloudProgressB) * _100.cloudFlowIntensity;
    vec3 right = normalize(cross(cloudNormal, vec3(0.0, 1.0, 0.0)));
    vec3 param_30 = cloudNormal;
    float param_31 = -flowShiftA.y;
    vec3 param_32 = right;
    vec3 shiftedGlobalCloudNormalA = normalize(rotateVector(param_30, param_31, param_32));
    vec3 param_33 = cloudNormal;
    float param_34 = -flowShiftB.y;
    vec3 param_35 = right;
    vec3 shiftedGlobalCloudNormalB = normalize(rotateVector(param_33, param_34, param_35));
    vec3 up = normalize(cross(cloudNormal, right));
    vec3 param_36 = shiftedGlobalCloudNormalA;
    float param_37 = flowShiftA.x;
    vec3 param_38 = up;
    shiftedGlobalCloudNormalA = normalize(rotateVector(param_36, param_37, param_38));
    vec3 param_39 = shiftedGlobalCloudNormalB;
    float param_40 = flowShiftB.x;
    vec3 param_41 = up;
    shiftedGlobalCloudNormalB = normalize(rotateVector(param_39, param_40, param_41));
    vec3 param_42 = shiftedGlobalCloudNormalA;
    vec2 shiftedCloudUVA = sphereNormalToUV(param_42);
    vec3 param_43 = shiftedGlobalCloudNormalB;
    vec2 shiftedCloudUVB = sphereNormalToUV(param_43);
    vec2 param_44 = shiftedCloudUVA;
    vec4 param_45 = _100.lookupCoordsGlobalCloud;
    vec4 shiftedCloudDataA = sampleSphereTexture(globalCloudTexture, param_44, param_45);
    vec2 param_46 = shiftedCloudUVB;
    vec4 param_47 = _100.lookupCoordsGlobalCloud;
    vec4 shiftedCloudDataB = sampleSphereTexture(globalCloudTexture, param_46, param_47);
    vec2 param_48 = shiftedCloudUVA;
    vec4 param_49 = _100.lookupCoordsGlobalCloudNormal;
    vec2 shiftedCloudNormalDataA = sampleSphereTexture(globalCloudNormalTexture, param_48, param_49).xy;
    vec2 param_50 = shiftedCloudUVB;
    vec4 param_51 = _100.lookupCoordsGlobalCloudNormal;
    vec2 shiftedCloudNormalDataB = sampleSphereTexture(globalCloudNormalTexture, param_50, param_51).xy;
    float blendAB = 0.5 + (0.5 * cos((PI * 2.0) * cloudProgressA));
    globalCloudColor = mix(shiftedCloudDataA, shiftedCloudDataB, vec4(blendAB));
    float cloudiness = clamp(1.0 - _100.cloudiness, 0.0, 1.0);
    float param_52 = globalCloudColor.w;
    float param_53 = cloudiness;
    globalCloudColor.w = clamp(rangeOffset(param_52, param_53), 0.0, 1.0);
    vec2 globalCloudNormalData = mix(shiftedCloudNormalDataA, shiftedCloudNormalDataB, vec2(blendAB));
    vec3 param_54 = sphereNormal;
    vec2 param_55 = globalCloudNormalData;
    float param_56 = _100.cloudNormalIntensity;
    globalCloudNormal = perturbNormal(param_54, param_55, param_56);
    vec4 _1066 = globalCloudColor;
    vec3 _1068 = _1066.xyz * clamp(cloudAtmosphericFresnel, 0.0, 1.0);
    globalCloudColor.x = _1068.x;
    globalCloudColor.y = _1068.y;
    globalCloudColor.z = _1068.z;
    vec4 heroCloudColor = vec4(0.0);
    vec3 param_57 = sphereNormal;
    HeroCloud param_58;
    param_58.positionAndSize = _100.heroClouds[0].positionAndSize;
    param_58.lookupCoord = _100.heroClouds[0].lookupCoord;
    param_58.rotation = _100.heroClouds[0].rotation;
    param_58.projectionType = _100.heroClouds[0].projectionType;
    param_58.cloudType = _100.heroClouds[0].cloudType;
    param_58.rotationBonus = _100.heroClouds[0].rotationBonus;
    vec4 heroCloudColor1 = drawHeroCloud(param_57, param_58);
    vec3 param_59 = sphereNormal;
    HeroCloud param_60;
    param_60.positionAndSize = _100.heroClouds[1].positionAndSize;
    param_60.lookupCoord = _100.heroClouds[1].lookupCoord;
    param_60.rotation = _100.heroClouds[1].rotation;
    param_60.projectionType = _100.heroClouds[1].projectionType;
    param_60.cloudType = _100.heroClouds[1].cloudType;
    param_60.rotationBonus = _100.heroClouds[1].rotationBonus;
    vec4 heroCloudColor2 = drawHeroCloud(param_59, param_60);
    vec3 param_61 = sphereNormal;
    HeroCloud param_62;
    param_62.positionAndSize = _100.heroClouds[2].positionAndSize;
    param_62.lookupCoord = _100.heroClouds[2].lookupCoord;
    param_62.rotation = _100.heroClouds[2].rotation;
    param_62.projectionType = _100.heroClouds[2].projectionType;
    param_62.cloudType = _100.heroClouds[2].cloudType;
    param_62.rotationBonus = _100.heroClouds[2].rotationBonus;
    vec4 heroCloudColor3 = drawHeroCloud(param_61, param_62);
    vec3 param_63 = sphereNormal;
    HeroCloud param_64;
    param_64.positionAndSize = _100.heroClouds[3].positionAndSize;
    param_64.lookupCoord = _100.heroClouds[3].lookupCoord;
    param_64.rotation = _100.heroClouds[3].rotation;
    param_64.projectionType = _100.heroClouds[3].projectionType;
    param_64.cloudType = _100.heroClouds[3].cloudType;
    param_64.rotationBonus = _100.heroClouds[3].rotationBonus;
    vec4 heroCloudColor4 = drawHeroCloud(param_63, param_64);
    vec3 heroCloudColorRGB = max(max(heroCloudColor1.xyz, heroCloudColor2.xyz), max(heroCloudColor3.xyz, heroCloudColor4.xyz));
    heroCloudColorRGB *= clamp(cloudAtmosphericFresnel, 0.0, 1.0);
    float heroCloudColorA = clamp(((heroCloudColor1.w + heroCloudColor2.w) + heroCloudColor3.w) + heroCloudColor4.w, 0.0, 1.0);
    heroCloudColor = vec4(heroCloudColorRGB, heroCloudColorA);
    globalCloudColor = mix(globalCloudColor, heroCloudColor, vec4(clamp(heroCloudColor.w, 0.0, 1.0)));
    globalCloudNormal = mix(globalCloudNormal, sphereNormal, vec3(clamp(heroCloudColor.w, 0.0, 1.0)));
    emissionColor += (((heroCloudColor.xyz * heroCloudColor.w) * cloudAtmosphericFresnel) * float(heroCloudsAreEmissive));
    float lightIntensityClouds = dot(globalCloudNormal, lightDir);
    lightIntensityClouds = pow(lightIntensityClouds + 0.5, 4.0);
    vec4 _1223 = globalCloudColor;
    vec4 _1225 = globalCloudColor;
    vec3 _1237 = mix(_1223.xyz, (_1225.xyz * 1.5) * _100.lightColor.xyz, vec3(clamp(lightIntensityClouds * 2.0, 0.0, 1.0)));
    globalCloudColor.x = _1237.x;
    globalCloudColor.y = _1237.y;
    globalCloudColor.z = _1237.z;
    fragColor = surfaceColor;
    vec4 _1247 = fragColor;
    vec3 _1257 = mix(_1247.xyz, globalCloudColor.xyz * lightIntensitySmooth, vec3(clamp(globalCloudColor.w, 0.0, 1.0)));
    fragColor.x = _1257.x;
    fragColor.y = _1257.y;
    fragColor.z = _1257.z;
    vec3 param_65 = normal;
    float param_66 = 2.0;
    fragColor = mix(fragColor, vec4((_100.atmosphereColor.xyz * 10.0) * lightIntensitySurfaceV3, 1.0), clamp((vec4(lightIntensitySmooth) * (fresnel(param_65, param_66) + 0.100000001490116119384765625)) * (_100.atmosphereColor.w * 10.0), vec4(0.0), vec4(1.0)));
    vec3 param_67 = normal - vec3(0.0, 0.0, 0.100000001490116119384765625);
    float param_68 = 2.0;
    emissionColor = ((emissionColor * _100.emissionScalar) * (1.0 - fresnel(param_67, param_68))) * (1.0 - (lightIntensitySurface * 0.60000002384185791015625));
    emissionColor = mix(vec3(0.0), emissionColor, vec3(surfaceAtmosphericFresnel));
    float _1328;
    if (emissionScalesWithShadow)
    {
        _1328 = 1.0 - lightIntensitySurface;
    }
    else
    {
        _1328 = 1.0;
    }
    vec4 _1337 = fragColor;
    vec3 _1339 = _1337.xyz + mix(vec3(0.0), mix(emissionColor, emissionColor * vec3(0.4587999880313873291015625, 0.4979999959468841552734375, 0.533299982547760009765625), vec3(clamp(globalCloudColor.w + 0.100000001490116119384765625, 0.0, 1.0))), vec3(_1328));
    fragColor.x = _1339.x;
    fragColor.y = _1339.y;
    fragColor.z = _1339.z;
    float distanceFade = clamp(1.0499999523162841796875 - (abs(_100.planetDistance) / 100.0), 0.0, 1.0);
    fragColor *= vec4(vec3(distanceFade), clamp(pow(distanceFade * 1.5, 0.20000000298023223876953125), 0.0, 1.0));
    float param_69 = dot(normal, vec3(0.0, 0.0, 1.0));
    float param_70 = 0.89999997615814208984375;
    fragColor *= cheapContrast(param_69, param_70);
}

