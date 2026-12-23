#version 330

struct GlobalData
{
    float distortion1;
    float distortion2;
    float distortion12_2;
    float distortion3;
    float fineDistortion;
    float grayscale;
    vec2 coord;
};

struct OverlayLayer
{
    uint shapeAndBlend;
    float cutoff;
    vec2 scale;
    vec4 tint;
};

struct DistortionLayer
{
    uint shape;
    float intensity;
    vec2 scale;
};

layout(std140) uniform fsConstants
{
    vec2 spriteSize;
    float time;
    float worldScale;
    uint worldUVModulo;
    float padding0_;
    float padding1_;
    float padding2_;
} _168;

layout(std140) uniform fsDistortionConstants
{
    vec4 entityGhostTint;
    vec4 entityGhostDeliveryTint;
    vec4 tileGhostTint;
    vec4 tileGhostDeliveryTint;
    vec4 precomputedDistorions[512];
} _870;

uniform sampler2D tex2;
uniform sampler2D tex;

flat in uint vExtra;
in vec2 vPosWorld;
in vec2 vRawUV;
in vec2 vUV;
layout(location = 0) out vec4 fragColor;
in vec4 vTint;
vec4 shaderTint;
float textureUVSize;
float shaderTransparency;

vec3 getPrecalculatedDistortion(int index)
{
    return _870.precomputedDistorions[index].xyz;
}

vec3 getPrecalculatedNoise(float coordinateY)
{
    float distortionIndexPrecise = 512.0 * (mod(coordinateY, 32.0) / 32.0);
    int distortionIndexA = int(mod(floor(distortionIndexPrecise), 512.0));
    int distortionIndexB = int(mod(ceil(distortionIndexPrecise), 512.0));
    float weightA = (1.0 - distortionIndexPrecise) + float(distortionIndexA);
    float weightB = 1.0 - weightA;
    int param = distortionIndexA;
    int param_1 = distortionIndexB;
    return (getPrecalculatedDistortion(param) * weightA) + (getPrecalculatedDistortion(param_1) * weightB);
}

float smoothFloor(float a, float tightness)
{
    return (a - 0.5) - (atan(((-tightness) * sin(6.28318023681640625 * a)) / (1.0 - (tightness * cos(6.28318023681640625 * a)))) / 3.141590118408203125);
}

float smoothFloorPeriodic(float a, float period, float tightness)
{
    float param = a / period;
    float param_1 = tightness;
    return period * smoothFloor(param, param_1);
}

vec2 simplexProjectTiled(vec2 coord_xy)
{
    return coord_xy + vec2(0.5 * coord_xy.y, 0.0);
}

vec2 simplexUnprojectTiled(vec2 coord_uv)
{
    return coord_uv - vec2(0.5 * coord_uv.y, 0.0);
}

vec3 permute(vec3 x0, vec3 p)
{
    vec3 x1 = mod(x0 * p.y, vec3(p.x));
    return floor(mod((x1 + vec3(p.z)) * x0, vec3(p.x)));
}

float taylorInvSqrt(float r)
{
    return 1.43427431583404541015625 - (0.8537347316741943359375 * r);
}

float simplexNoise2Tiled(vec2 v, float period)
{
    vec2 param = v;
    vec2 j0 = floor(simplexProjectTiled(param));
    vec2 param_1 = j0;
    vec2 x0 = v - simplexUnprojectTiled(param_1);
    bvec2 _306 = bvec2(x0.x > x0.y);
    vec2 j1 = vec2(_306.x ? vec2(1.0, 0.0).x : vec2(0.0, 1.0).x, _306.y ? vec2(1.0, 0.0).y : vec2(0.0, 1.0).y);
    vec2 param_2 = j1;
    vec2 x1 = x0 - simplexUnprojectTiled(param_2);
    vec2 param_3 = vec2(1.0);
    vec2 x2 = x0 - simplexUnprojectTiled(param_3);
    vec2 i0 = j0;
    vec2 i1 = j0 + j1;
    vec2 i2 = j0 + vec2(1.0);
    vec3 ix = vec3(i0.x, i1.x, i2.x);
    vec3 iy = vec3(i0.y, i1.y, i2.y);
    ix -= ((vec3(0.5) * iy) * floor(iy / vec3(period)));
    ix = mod(ix, vec3(period));
    iy = mod(iy, vec3(period));
    vec3 param_4 = iy;
    vec3 param_5 = vec3(289.0, 34.0, 1.0);
    vec3 param_6 = permute(param_4, param_5) + ix;
    vec3 param_7 = vec3(289.0, 34.0, 1.0);
    vec3 p = permute(param_6, param_7);
    vec3 x = fract(p / vec3(7.0));
    vec3 h = vec3(0.5) - abs(x);
    vec3 sx = (vec3(lessThan(x, vec3(0.0))) * 2.0) - vec3(1.0);
    vec3 sh = vec3(lessThan(h, vec3(0.0)));
    vec3 a0 = x + (sx * sh);
    vec2 p0 = vec2(a0.x, h.x);
    vec2 p1 = vec2(a0.y, h.y);
    vec2 p2 = vec2(a0.z, h.z);
    float param_8 = dot(p0, p0);
    p0 *= taylorInvSqrt(param_8);
    float param_9 = dot(p1, p1);
    p1 *= taylorInvSqrt(param_9);
    float param_10 = dot(p2, p2);
    p2 *= taylorInvSqrt(param_10);
    vec3 g = vec3(dot(p0, x0), dot(p1, x1), dot(p2, x2));
    vec3 m = max(vec3(0.800000011920928955078125) - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), vec3(0.0));
    return 0.5 + (10.0 * dot((m * m) * m, g));
}

vec2 distortionScanlines(vec2 scale, GlobalData globals)
{
    float param = _168.time;
    float param_1 = 15.0;
    float param_2 = 0.0500000007450580596923828125;
    float param_3 = 0.5 * globals.coord.y;
    float param_4 = 0.0500000007450580596923828125;
    vec2 param_5 = vec2(smoothFloorPeriodic(param, param_1, param_2) / 15.0, smoothFloor(param_3, param_4));
    float param_6 = float(_168.worldUVModulo);
    float randomDirectionStripWide = (-1.0) + (2.0 * simplexNoise2Tiled(param_5, param_6));
    float shimmerAmount = 2.0 * randomDirectionStripWide;
    shimmerAmount *= (globals.distortion3 * globals.distortion12_2);
    return vec2(shimmerAmount, 0.0);
}

vec2 distortionSinMove(vec2 scale, GlobalData globals)
{
    return vec2(sin((globals.coord.y * scale.x) + (_168.time * scale.y)), 0.0);
}

vec2 getDistortion(uint type, vec2 scale, GlobalData globals)
{
    switch (int(type))
    {
        case 1:
        {
            vec2 param = scale;
            GlobalData param_1 = globals;
            return distortionScanlines(param, param_1);
        }
        case 3:
        {
            vec2 param_2 = scale;
            GlobalData param_3 = globals;
            return distortionSinMove(param_2, param_3);
        }
        default:
        {
            return vec2(0.0);
        }
    }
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

vec4 getGhostTint()
{
    uint type = (vExtra >> 9u) & 7u;
    if (type == 1u)
    {
        return _870.entityGhostTint;
    }
    if (type == 2u)
    {
        return _870.entityGhostDeliveryTint;
    }
    if (type == 3u)
    {
        return _870.tileGhostTint;
    }
    if (type == 4u)
    {
        return _870.tileGhostDeliveryTint;
    }
    return vec4(1.0);
}

vec3 screen(vec3 a, vec3 b)
{
    return vec3(1.0) - ((vec3(1.0) - a) * (vec3(1.0) - b));
}

vec3 multiply(vec3 a, vec3 b)
{
    return a * b;
}

float overlay(float a, float b)
{
    float _538;
    if (a < 0.5)
    {
        _538 = (2.0 * a) * b;
    }
    else
    {
        _538 = 1.0 - ((2.0 * (1.0 - a)) * (1.0 - b));
    }
    return _538;
}

vec3 overlay(vec3 a, vec3 b)
{
    float param = a.x;
    float param_1 = b.x;
    float param_2 = a.y;
    float param_3 = b.y;
    float param_4 = a.z;
    float param_5 = b.z;
    return vec3(overlay(param, param_1), overlay(param_2, param_3), overlay(param_4, param_5));
}

vec3 colorDodge(vec3 a, vec3 b)
{
    return a / (vec3(1.0) - b);
}

vec3 subtract(vec3 a, vec3 b)
{
    return a - b;
}

float difference(float a, float b)
{
    return abs(a - b);
}

vec3 difference(vec3 a, vec3 b)
{
    float param = a.x;
    float param_1 = b.x;
    float param_2 = a.y;
    float param_3 = b.y;
    float param_4 = a.z;
    float param_5 = b.z;
    return vec3(difference(param, param_1), difference(param_2, param_3), difference(param_4, param_5));
}

vec3 applyEffect(uint type, vec3 a, vec3 b)
{
    switch (int(type))
    {
        case 1:
        {
            vec3 param = a;
            vec3 param_1 = b;
            return screen(param, param_1);
        }
        case 2:
        {
            vec3 param_2 = a;
            vec3 param_3 = b;
            return multiply(param_2, param_3);
        }
        case 3:
        {
            vec3 param_4 = a;
            vec3 param_5 = b;
            return overlay(param_4, param_5);
        }
        case 6:
        {
            vec3 param_6 = a;
            vec3 param_7 = b;
            return colorDodge(param_6, param_7);
        }
        case 10:
        {
            vec3 param_8 = a;
            vec3 param_9 = b;
            return subtract(param_8, param_9);
        }
        case 11:
        {
            vec3 param_10 = a;
            vec3 param_11 = b;
            return difference(param_10, param_11);
        }
        default:
        {
            return b;
        }
    }
}

uint getShapeValue(uint arg)
{
    return (arg >> 0u) & 65535u;
}

uint getBlendModeValue(uint arg)
{
    return (arg >> 16u) & 65535u;
}

float shapeScanlines(vec2 scale, GlobalData globals)
{
    return abs(globals.fineDistortion);
}

float getShape(uint type, vec2 scale, GlobalData globals)
{
    switch (int(type))
    {
        case 1:
        {
            return 1.0;
        }
        case 4:
        {
            vec2 param = scale;
            GlobalData param_1 = globals;
            return shapeScanlines(param, param_1);
        }
        default:
        {
            return 0.0;
        }
    }
}

vec3 applyShapeOverlay(OverlayLayer ol, vec3 baseColor, GlobalData globals, bool _inverse)
{
    uint param = ol.shapeAndBlend;
    uint shapeType = getShapeValue(param);
    uint param_1 = ol.shapeAndBlend;
    uint blendType = getBlendModeValue(param_1);
    bool _707 = ol.cutoff >= 0.0;
    bool _716;
    if (_707)
    {
        _716 = globals.grayscale < ol.cutoff;
    }
    else
    {
        _716 = _707;
    }
    if (_716)
    {
        return baseColor;
    }
    bool _723 = ol.cutoff < 0.0;
    bool _732;
    if (_723)
    {
        _732 = globals.grayscale > (-ol.cutoff);
    }
    else
    {
        _732 = _723;
    }
    if (_732)
    {
        return baseColor;
    }
    uint param_2 = shapeType;
    vec2 param_3 = ol.scale;
    GlobalData param_4 = globals;
    float intensity = getShape(param_2, param_3, param_4) * ol.tint.w;
    uint param_5 = blendType;
    vec3 param_6 = baseColor;
    vec3 param_7 = ol.tint.xyz;
    vec3 appliedColor = applyEffect(param_5, param_6, param_7);
    float _764;
    if (_inverse)
    {
        _764 = 1.0 - intensity;
    }
    else
    {
        _764 = intensity;
    }
    return mix(baseColor, appliedColor, vec3(_764));
}

vec3 applyShapeOverlay(OverlayLayer ol, vec3 baseColor, GlobalData globals)
{
    OverlayLayer param = ol;
    vec3 param_1 = baseColor;
    GlobalData param_2 = globals;
    bool param_3 = false;
    return applyShapeOverlay(param, param_1, param_2, param_3);
}

void main()
{
    shaderTint = vec4(0.225995004177093505859375, 0.412744998931884765625, 0.4656859934329986572265625, 1.0);
    textureUVSize = 12.0 / _168.spriteSize.x;
    shaderTransparency = 0.629000008106231689453125;
    bool visualizeBorders = false;
    bool proportionalDistortion = false;
    bool rectangleBound = ((vExtra >> 8u) & 1u) > 0u;
    bool usesYCoCg = _168.worldScale >= 0.0;
    GlobalData globals;
    globals.coord = vec2(0.0, mod((vPosWorld.y / 128.0) + (vPosWorld.x / abs(_168.worldScale)), float(_168.worldUVModulo)));
    float param = globals.coord.y;
    vec3 noises = getPrecalculatedNoise(param);
    globals.distortion1 = noises.x;
    globals.distortion2 = noises.y;
    float distortion_12max = min(globals.distortion1, globals.distortion2);
    globals.distortion12_2 = distortion_12max * distortion_12max;
    globals.distortion3 = noises.z;
    globals.fineDistortion = globals.distortion12_2 - (globals.distortion3 * globals.distortion12_2);
    vec2 stripDistortion = vec2(0.0);
    uint param_1 = 1u;
    vec2 param_2 = vec2(1.0);
    GlobalData param_3 = globals;
    stripDistortion += (getDistortion(param_1, param_2, param_3) * 1.0);
    uint param_4 = 3u;
    vec2 param_5 = vec2(5.0, 1.059999942779541015625);
    GlobalData param_6 = globals;
    stripDistortion += (getDistortion(param_4, param_5, param_6) * 0.100000001490116119384765625);
    stripDistortion /= vec2(1.10000002384185791015625);
    float r = float(vExtra & 255u) / 255.0;
    float b = (1.0 - r) / 2.0;
    b = (1.0 / (2.0 * r)) - 0.5;
    vec2 rawUV = vRawUV;
    rawUV.x = ((1.0 + (2.0 * b)) * rawUV.x) - b;
    float rectangleIntensity = 1.0;
    if (rectangleBound)
    {
        vec2 rectCoord = abs(rawUV - vec2(0.5));
        float dx = max(0.0, max(0.20000000298023223876953125 - rawUV.x, rawUV.x - 0.800000011920928955078125)) * 5.0;
        float dy = max(0.0, max(0.20000000298023223876953125 - rawUV.y, rawUV.y - 0.800000011920928955078125)) * 5.0;
        rectangleIntensity = max(0.0, 1.0 - sqrt((dx * dx) + (dy * dy)));
    }
    vec2 transformedRawUV = rawUV + ((stripDistortion * b) * rectangleIntensity);
    bool _1125 = transformedRawUV.x <= 0.0;
    bool _1132;
    if (!_1125)
    {
        _1132 = transformedRawUV.y <= 0.0;
    }
    else
    {
        _1132 = _1125;
    }
    bool _1139;
    if (!_1132)
    {
        _1139 = transformedRawUV.x >= 1.0;
    }
    else
    {
        _1139 = _1132;
    }
    bool _1146;
    if (!_1139)
    {
        _1146 = transformedRawUV.y >= 1.0;
    }
    else
    {
        _1146 = _1139;
    }
    if (_1146)
    {
        discard;
    }
    stripDistortion *= textureUVSize;
    vec2 transformedUV = vUV + (stripDistortion * rectangleIntensity);
    float alpha = texture(tex2, transformedUV).x;
    vec4 sampledColor = texture(tex, transformedUV);
    vec4 _1178;
    if (usesYCoCg)
    {
        vec4 param_7 = sampledColor;
        float param_8 = alpha;
        _1178 = YCoCgToRGB(param_7, param_8);
    }
    else
    {
        _1178 = sampledColor;
    }
    fragColor = _1178;
    vec4 og = fragColor;
    vec4 ghostTypeTint = getGhostTint();
    vec4 _1195 = fragColor;
    vec3 _1197 = _1195.xyz * ghostTypeTint.xyz;
    fragColor.x = _1197.x;
    fragColor.y = _1197.y;
    fragColor.z = _1197.z;
    uint param_9 = 6u;
    vec3 param_10 = fragColor.xyz;
    vec3 param_11 = shaderTint.xyz;
    vec3 _1213 = applyEffect(param_9, param_10, param_11);
    fragColor.x = _1213.x;
    fragColor.y = _1213.y;
    fragColor.z = _1213.z;
    fragColor.w *= shaderTransparency;
    globals.grayscale = ((0.2989999949932098388671875 * og.x) + (0.58700001239776611328125 * og.y)) + (0.114000000059604644775390625 * og.z);
    OverlayLayer param_12 = OverlayLayer(720900u, 0.0, vec2(9.03999996185302734375, 6.03999996185302734375), vec4(0.0, 0.841000020503997802734375, 1.0, 0.4939999878406524658203125));
    vec3 param_13 = fragColor.xyz;
    GlobalData param_14 = globals;
    vec3 _1254 = applyShapeOverlay(param_12, param_13, param_14);
    fragColor.x = _1254.x;
    fragColor.y = _1254.y;
    fragColor.z = _1254.z;
    OverlayLayer param_15 = OverlayLayer(655361u, 0.0, vec2(1.0), vec4(0.529411971569061279296875, 0.2823530137538909912109375, 0.0, 0.078429996967315673828125));
    vec3 param_16 = fragColor.xyz;
    GlobalData param_17 = globals;
    vec3 _1273 = applyShapeOverlay(param_15, param_16, param_17);
    fragColor.x = _1273.x;
    fragColor.y = _1273.y;
    fragColor.z = _1273.z;
    OverlayLayer param_18 = OverlayLayer(196609u, -1.0, vec2(1.0), vec4(0.117646999657154083251953125, 0.5434830188751220703125, 0.67451000213623046875, 0.75686299800872802734375));
    vec3 param_19 = fragColor.xyz;
    GlobalData param_20 = globals;
    vec3 _1293 = applyShapeOverlay(param_18, param_19, param_20);
    fragColor.x = _1293.x;
    fragColor.y = _1293.y;
    fragColor.z = _1293.z;
    OverlayLayer param_21 = OverlayLayer(131076u, -0.730000019073486328125, vec2(5.69999980926513671875, 8.27999973297119140625), vec4(1.0, 0.0, 0.0, 0.995999991893768310546875));
    vec3 param_22 = fragColor.xyz;
    GlobalData param_23 = globals;
    vec3 _1314 = applyShapeOverlay(param_21, param_22, param_23);
    fragColor.x = _1314.x;
    fragColor.y = _1314.y;
    fragColor.z = _1314.z;
    OverlayLayer param_24 = OverlayLayer(65537u, -1.0, vec2(1.0), vec4(0.09890399873256683349609375, 0.605912029743194580078125, 0.960784018039703369140625, 0.16099999845027923583984375));
    vec3 param_25 = fragColor.xyz;
    GlobalData param_26 = globals;
    vec3 _1334 = applyShapeOverlay(param_24, param_25, param_26);
    fragColor.x = _1334.x;
    fragColor.y = _1334.y;
    fragColor.z = _1334.z;
    OverlayLayer param_27 = OverlayLayer(65540u, 0.0900000035762786865234375, vec2(10.0, -7.11999988555908203125), vec4(0.0, 1.0, 0.087999999523162841796875, 0.5099999904632568359375));
    vec3 param_28 = fragColor.xyz;
    GlobalData param_29 = globals;
    vec3 _1355 = applyShapeOverlay(param_27, param_28, param_29);
    fragColor.x = _1355.x;
    fragColor.y = _1355.y;
    fragColor.z = _1355.z;
    float _1363 = fragColor.w;
    vec4 _1364 = fragColor;
    vec3 _1366 = _1364.xyz * _1363;
    fragColor.x = _1366.x;
    fragColor.y = _1366.y;
    fragColor.z = _1366.z;
    fragColor *= (vTint / ghostTypeTint);
}

