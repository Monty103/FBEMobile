#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"
#pragma clang diagnostic ignored "-Wmissing-braces"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

template<typename T, size_t Num>
struct spvUnsafeArray
{
    T elements[Num ? Num : 1];
    
    thread T& operator [] (size_t pos) thread
    {
        return elements[pos];
    }
    constexpr const thread T& operator [] (size_t pos) const thread
    {
        return elements[pos];
    }
    
    device T& operator [] (size_t pos) device
    {
        return elements[pos];
    }
    constexpr const device T& operator [] (size_t pos) const device
    {
        return elements[pos];
    }
    
    constexpr const constant T& operator [] (size_t pos) const constant
    {
        return elements[pos];
    }
    
    threadgroup T& operator [] (size_t pos) threadgroup
    {
        return elements[pos];
    }
    constexpr const threadgroup T& operator [] (size_t pos) const threadgroup
    {
        return elements[pos];
    }
};

// Implementation of the GLSL mod() function, which is slightly different than Metal fmod()
template<typename Tx, typename Ty>
inline Tx mod(Tx x, Ty y)
{
    return x - y * floor(x / y);
}

struct GlobalData
{
    float distortion1;
    float distortion2;
    float distortion12_2;
    float distortion3;
    float fineDistortion;
    float grayscale;
    float2 coord;
};

struct OverlayLayer
{
    uint shapeAndBlend;
    float cutoff;
    float2 scale;
    float4 tint;
};

struct fsConstants
{
    float2 spriteSize;
    float time;
    float worldScale;
    uint worldUVModulo;
    float padding0_;
    float padding1_;
    float padding2_;
};

struct fsDistortionConstants
{
    float4 entityGhostTint;
    float4 entityGhostDeliveryTint;
    float4 tileGhostTint;
    float4 tileGhostDeliveryTint;
    float4 precomputedDistorions[512];
};

struct DistortionLayer
{
    uint shape;
    float intensity;
    float2 scale;
};

constant spvUnsafeArray<OverlayLayer, 6> _1383 = spvUnsafeArray<OverlayLayer, 6>({ OverlayLayer{ 720900u, 0.0, float2(9.03999996185302734375, 6.03999996185302734375), float4(0.0, 0.841000020503997802734375, 1.0, 0.4939999878406524658203125) }, OverlayLayer{ 655361u, 0.0, float2(1.0), float4(0.529411971569061279296875, 0.2823530137538909912109375, 0.0, 0.078429996967315673828125) }, OverlayLayer{ 196609u, -1.0, float2(1.0), float4(0.117646999657154083251953125, 0.5434830188751220703125, 0.67451000213623046875, 0.75686299800872802734375) }, OverlayLayer{ 131076u, -0.730000019073486328125, float2(5.69999980926513671875, 8.27999973297119140625), float4(1.0, 0.0, 0.0, 0.995999991893768310546875) }, OverlayLayer{ 65537u, -1.0, float2(1.0), float4(0.09890399873256683349609375, 0.605912029743194580078125, 0.960784018039703369140625, 0.16099999845027923583984375) }, OverlayLayer{ 65540u, 0.0900000035762786865234375, float2(10.0, -7.11999988555908203125), float4(0.0, 1.0, 0.087999999523162841796875, 0.5099999904632568359375) } });
constant spvUnsafeArray<DistortionLayer, 2> _1388 = spvUnsafeArray<DistortionLayer, 2>({ DistortionLayer{ 1u, 1.0, float2(1.0) }, DistortionLayer{ 3u, 0.100000001490116119384765625, float2(5.0, 1.059999942779541015625) } });

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float2 vUV [[user(locn0)]];
    float2 vRawUV [[user(locn1)]];
    float4 vTint [[user(locn2)]];
    float2 vPosWorld [[user(locn3)]];
    uint vExtra [[user(locn4)]];
};

static inline __attribute__((always_inline))
float3 getPrecalculatedDistortion(thread const int& index, constant fsDistortionConstants& _870)
{
    return _870.precomputedDistorions[index].xyz;
}

static inline __attribute__((always_inline))
float3 getPrecalculatedNoise(thread const float& coordinateY, constant fsDistortionConstants& _870)
{
    float distortionIndexPrecise = 512.0 * (mod(coordinateY, 32.0) / 32.0);
    int distortionIndexA = int(mod(floor(distortionIndexPrecise), 512.0));
    int distortionIndexB = int(mod(ceil(distortionIndexPrecise), 512.0));
    float weightA = (1.0 - distortionIndexPrecise) + float(distortionIndexA);
    float weightB = 1.0 - weightA;
    int param = distortionIndexA;
    int param_1 = distortionIndexB;
    return (getPrecalculatedDistortion(param, _870) * weightA) + (getPrecalculatedDistortion(param_1, _870) * weightB);
}

static inline __attribute__((always_inline))
float smoothFloor(thread const float& a, thread const float& tightness)
{
    return (a - 0.5) - (atan(((-tightness) * sin(6.28318023681640625 * a)) / (1.0 - (tightness * cos(6.28318023681640625 * a)))) / 3.141590118408203125);
}

static inline __attribute__((always_inline))
float smoothFloorPeriodic(thread const float& a, thread const float& period, thread const float& tightness)
{
    float param = a / period;
    float param_1 = tightness;
    return period * smoothFloor(param, param_1);
}

static inline __attribute__((always_inline))
float2 simplexProjectTiled(thread const float2& coord_xy)
{
    return coord_xy + float2(0.5 * coord_xy.y, 0.0);
}

static inline __attribute__((always_inline))
float2 simplexUnprojectTiled(thread const float2& coord_uv)
{
    return coord_uv - float2(0.5 * coord_uv.y, 0.0);
}

static inline __attribute__((always_inline))
float3 permute(thread const float3& x0, thread const float3& p)
{
    float3 x1 = mod(x0 * p.y, float3(p.x));
    return floor(mod((x1 + float3(p.z)) * x0, float3(p.x)));
}

static inline __attribute__((always_inline))
float taylorInvSqrt(thread const float& r)
{
    return 1.43427431583404541015625 - (0.8537347316741943359375 * r);
}

static inline __attribute__((always_inline))
float simplexNoise2Tiled(thread const float2& v, thread const float& period)
{
    float2 param = v;
    float2 j0 = floor(simplexProjectTiled(param));
    float2 param_1 = j0;
    float2 x0 = v - simplexUnprojectTiled(param_1);
    float2 j1 = select(float2(0.0, 1.0), float2(1.0, 0.0), bool2(x0.x > x0.y));
    float2 param_2 = j1;
    float2 x1 = x0 - simplexUnprojectTiled(param_2);
    float2 param_3 = float2(1.0);
    float2 x2 = x0 - simplexUnprojectTiled(param_3);
    float2 i0 = j0;
    float2 i1 = j0 + j1;
    float2 i2 = j0 + float2(1.0);
    float3 ix = float3(i0.x, i1.x, i2.x);
    float3 iy = float3(i0.y, i1.y, i2.y);
    ix -= ((float3(0.5) * iy) * floor(iy / float3(period)));
    ix = mod(ix, float3(period));
    iy = mod(iy, float3(period));
    float3 param_4 = iy;
    float3 param_5 = float3(289.0, 34.0, 1.0);
    float3 param_6 = permute(param_4, param_5) + ix;
    float3 param_7 = float3(289.0, 34.0, 1.0);
    float3 p = permute(param_6, param_7);
    float3 x = fract(p / float3(7.0));
    float3 h = float3(0.5) - abs(x);
    float3 sx = (float3(x < float3(0.0)) * 2.0) - float3(1.0);
    float3 sh = float3(h < float3(0.0));
    float3 a0 = x + (sx * sh);
    float2 p0 = float2(a0.x, h.x);
    float2 p1 = float2(a0.y, h.y);
    float2 p2 = float2(a0.z, h.z);
    float param_8 = dot(p0, p0);
    p0 *= taylorInvSqrt(param_8);
    float param_9 = dot(p1, p1);
    p1 *= taylorInvSqrt(param_9);
    float param_10 = dot(p2, p2);
    p2 *= taylorInvSqrt(param_10);
    float3 g = float3(dot(p0, x0), dot(p1, x1), dot(p2, x2));
    float3 m = fast::max(float3(0.800000011920928955078125) - float3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), float3(0.0));
    return 0.5 + (10.0 * dot((m * m) * m, g));
}

static inline __attribute__((always_inline))
float2 distortionScanlines(thread const float2& scale, thread const GlobalData& globals, constant fsConstants& _168)
{
    float param = _168.time;
    float param_1 = 15.0;
    float param_2 = 0.0500000007450580596923828125;
    float param_3 = 0.5 * globals.coord.y;
    float param_4 = 0.0500000007450580596923828125;
    float2 param_5 = float2(smoothFloorPeriodic(param, param_1, param_2) / 15.0, smoothFloor(param_3, param_4));
    float param_6 = float(_168.worldUVModulo);
    float randomDirectionStripWide = (-1.0) + (2.0 * simplexNoise2Tiled(param_5, param_6));
    float shimmerAmount = 2.0 * randomDirectionStripWide;
    shimmerAmount *= (globals.distortion3 * globals.distortion12_2);
    return float2(shimmerAmount, 0.0);
}

static inline __attribute__((always_inline))
float2 distortionSinMove(thread const float2& scale, thread const GlobalData& globals, constant fsConstants& _168)
{
    return float2(sin((globals.coord.y * scale.x) + (_168.time * scale.y)), 0.0);
}

static inline __attribute__((always_inline))
float2 getDistortion(thread const uint& type, thread const float2& scale, thread const GlobalData& globals, constant fsConstants& _168)
{
    switch (int(type))
    {
        case 1:
        {
            float2 param = scale;
            GlobalData param_1 = globals;
            return distortionScanlines(param, param_1, _168);
        }
        case 3:
        {
            float2 param_2 = scale;
            GlobalData param_3 = globals;
            return distortionSinMove(param_2, param_3, _168);
        }
        default:
        {
            return float2(0.0);
        }
    }
}

static inline __attribute__((always_inline))
float4 YCoCgToRGB(thread const float4& ycocg, thread const float& alpha)
{
    float Y = ycocg.w;
    float scale = 1.0 / ((31.875 * ycocg.z) + 1.0);
    float Co = (ycocg.x - 0.501960813999176025390625) * scale;
    float Cg = (ycocg.y - 0.501960813999176025390625) * scale;
    float R = (Y + Co) - Cg;
    float G = Y + Cg;
    float B = (Y - Co) - Cg;
    return float4(R, G, B, alpha);
}

static inline __attribute__((always_inline))
float4 getGhostTint(constant fsDistortionConstants& _870, thread uint& vExtra)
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
    return float4(1.0);
}

static inline __attribute__((always_inline))
float3 screen(thread const float3& a, thread const float3& b)
{
    return float3(1.0) - ((float3(1.0) - a) * (float3(1.0) - b));
}

static inline __attribute__((always_inline))
float3 multiply(thread const float3& a, thread const float3& b)
{
    return a * b;
}

static inline __attribute__((always_inline))
float overlay(thread const float& a, thread const float& b)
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

static inline __attribute__((always_inline))
float3 overlay(thread const float3& a, thread const float3& b)
{
    float param = a.x;
    float param_1 = b.x;
    float param_2 = a.y;
    float param_3 = b.y;
    float param_4 = a.z;
    float param_5 = b.z;
    return float3(overlay(param, param_1), overlay(param_2, param_3), overlay(param_4, param_5));
}

static inline __attribute__((always_inline))
float3 colorDodge(thread const float3& a, thread const float3& b)
{
    return a / (float3(1.0) - b);
}

static inline __attribute__((always_inline))
float3 subtract(thread const float3& a, thread const float3& b)
{
    return a - b;
}

static inline __attribute__((always_inline))
float difference(thread const float& a, thread const float& b)
{
    return abs(a - b);
}

static inline __attribute__((always_inline))
float3 difference(thread const float3& a, thread const float3& b)
{
    float param = a.x;
    float param_1 = b.x;
    float param_2 = a.y;
    float param_3 = b.y;
    float param_4 = a.z;
    float param_5 = b.z;
    return float3(difference(param, param_1), difference(param_2, param_3), difference(param_4, param_5));
}

static inline __attribute__((always_inline))
float3 applyEffect(thread const uint& type, thread const float3& a, thread const float3& b)
{
    switch (int(type))
    {
        case 1:
        {
            float3 param = a;
            float3 param_1 = b;
            return screen(param, param_1);
        }
        case 2:
        {
            float3 param_2 = a;
            float3 param_3 = b;
            return multiply(param_2, param_3);
        }
        case 3:
        {
            float3 param_4 = a;
            float3 param_5 = b;
            return overlay(param_4, param_5);
        }
        case 6:
        {
            float3 param_6 = a;
            float3 param_7 = b;
            return colorDodge(param_6, param_7);
        }
        case 10:
        {
            float3 param_8 = a;
            float3 param_9 = b;
            return subtract(param_8, param_9);
        }
        case 11:
        {
            float3 param_10 = a;
            float3 param_11 = b;
            return difference(param_10, param_11);
        }
        default:
        {
            return b;
        }
    }
}

static inline __attribute__((always_inline))
uint getShapeValue(thread const uint& arg)
{
    return (arg >> 0u) & 65535u;
}

static inline __attribute__((always_inline))
uint getBlendModeValue(thread const uint& arg)
{
    return (arg >> 16u) & 65535u;
}

static inline __attribute__((always_inline))
float shapeScanlines(thread const float2& scale, thread const GlobalData& globals)
{
    return abs(globals.fineDistortion);
}

static inline __attribute__((always_inline))
float getShape(thread const uint& type, thread const float2& scale, thread const GlobalData& globals)
{
    switch (int(type))
    {
        case 1:
        {
            return 1.0;
        }
        case 4:
        {
            float2 param = scale;
            GlobalData param_1 = globals;
            return shapeScanlines(param, param_1);
        }
        default:
        {
            return 0.0;
        }
    }
}

static inline __attribute__((always_inline))
float3 applyShapeOverlay(thread const OverlayLayer& ol, thread const float3& baseColor, thread const GlobalData& globals, thread const bool& _inverse)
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
    float2 param_3 = ol.scale;
    GlobalData param_4 = globals;
    float intensity = getShape(param_2, param_3, param_4) * ol.tint.w;
    uint param_5 = blendType;
    float3 param_6 = baseColor;
    float3 param_7 = ol.tint.xyz;
    float3 appliedColor = applyEffect(param_5, param_6, param_7);
    float _764;
    if (_inverse)
    {
        _764 = 1.0 - intensity;
    }
    else
    {
        _764 = intensity;
    }
    return mix(baseColor, appliedColor, float3(_764));
}

static inline __attribute__((always_inline))
float3 applyShapeOverlay(thread const OverlayLayer& ol, thread const float3& baseColor, thread const GlobalData& globals)
{
    OverlayLayer param = ol;
    float3 param_1 = baseColor;
    GlobalData param_2 = globals;
    bool param_3 = false;
    return applyShapeOverlay(param, param_1, param_2, param_3);
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsDistortionConstants& _870 [[buffer(1)]], constant fsConstants& _168 [[buffer(2)]], texture2d<float> tex [[texture(0)]], texture2d<float> tex2 [[texture(1)]], sampler texSmplr [[sampler(0)]], sampler tex2Smplr [[sampler(1)]])
{
    main0_out out = {};
    float4 shaderTint = float4(0.225995004177093505859375, 0.412744998931884765625, 0.4656859934329986572265625, 1.0);
    float textureUVSize = 12.0 / _168.spriteSize.x;
    float shaderTransparency = 0.629000008106231689453125;
    bool visualizeBorders = false;
    bool proportionalDistortion = false;
    bool rectangleBound = ((in.vExtra >> 8u) & 1u) > 0u;
    bool usesYCoCg = _168.worldScale >= 0.0;
    GlobalData globals;
    globals.coord = float2(0.0, mod((in.vPosWorld.y / 128.0) + (in.vPosWorld.x / abs(_168.worldScale)), float(_168.worldUVModulo)));
    float param = globals.coord.y;
    float3 noises = getPrecalculatedNoise(param, _870);
    globals.distortion1 = noises.x;
    globals.distortion2 = noises.y;
    float distortion_12max = fast::min(globals.distortion1, globals.distortion2);
    globals.distortion12_2 = distortion_12max * distortion_12max;
    globals.distortion3 = noises.z;
    globals.fineDistortion = globals.distortion12_2 - (globals.distortion3 * globals.distortion12_2);
    float2 stripDistortion = float2(0.0);
    uint param_1 = 1u;
    float2 param_2 = float2(1.0);
    GlobalData param_3 = globals;
    stripDistortion += (getDistortion(param_1, param_2, param_3, _168) * 1.0);
    uint param_4 = 3u;
    float2 param_5 = float2(5.0, 1.059999942779541015625);
    GlobalData param_6 = globals;
    stripDistortion += (getDistortion(param_4, param_5, param_6, _168) * 0.100000001490116119384765625);
    stripDistortion /= float2(1.10000002384185791015625);
    float r = float(in.vExtra & 255u) / 255.0;
    float b = (1.0 - r) / 2.0;
    b = (1.0 / (2.0 * r)) - 0.5;
    float2 rawUV = in.vRawUV;
    rawUV.x = ((1.0 + (2.0 * b)) * rawUV.x) - b;
    float rectangleIntensity = 1.0;
    if (rectangleBound)
    {
        float2 rectCoord = abs(rawUV - float2(0.5));
        float dx = fast::max(0.0, fast::max(0.20000000298023223876953125 - rawUV.x, rawUV.x - 0.800000011920928955078125)) * 5.0;
        float dy = fast::max(0.0, fast::max(0.20000000298023223876953125 - rawUV.y, rawUV.y - 0.800000011920928955078125)) * 5.0;
        rectangleIntensity = fast::max(0.0, 1.0 - sqrt((dx * dx) + (dy * dy)));
    }
    float2 transformedRawUV = rawUV + ((stripDistortion * b) * rectangleIntensity);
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
        discard_fragment();
    }
    stripDistortion *= textureUVSize;
    float2 transformedUV = in.vUV + (stripDistortion * rectangleIntensity);
    float alpha = tex2.sample(tex2Smplr, transformedUV).x;
    float4 sampledColor = tex.sample(texSmplr, transformedUV);
    float4 _1178;
    if (usesYCoCg)
    {
        float4 param_7 = sampledColor;
        float param_8 = alpha;
        _1178 = YCoCgToRGB(param_7, param_8);
    }
    else
    {
        _1178 = sampledColor;
    }
    out.fragColor = _1178;
    float4 og = out.fragColor;
    float4 ghostTypeTint = getGhostTint(_870, in.vExtra);
    float4 _1195 = out.fragColor;
    float3 _1197 = _1195.xyz * ghostTypeTint.xyz;
    out.fragColor.x = _1197.x;
    out.fragColor.y = _1197.y;
    out.fragColor.z = _1197.z;
    uint param_9 = 6u;
    float3 param_10 = out.fragColor.xyz;
    float3 param_11 = shaderTint.xyz;
    float3 _1213 = applyEffect(param_9, param_10, param_11);
    out.fragColor.x = _1213.x;
    out.fragColor.y = _1213.y;
    out.fragColor.z = _1213.z;
    out.fragColor.w *= shaderTransparency;
    globals.grayscale = ((0.2989999949932098388671875 * og.x) + (0.58700001239776611328125 * og.y)) + (0.114000000059604644775390625 * og.z);
    OverlayLayer param_12 = OverlayLayer{ 720900u, 0.0, float2(9.03999996185302734375, 6.03999996185302734375), float4(0.0, 0.841000020503997802734375, 1.0, 0.4939999878406524658203125) };
    float3 param_13 = out.fragColor.xyz;
    GlobalData param_14 = globals;
    float3 _1254 = applyShapeOverlay(param_12, param_13, param_14);
    out.fragColor.x = _1254.x;
    out.fragColor.y = _1254.y;
    out.fragColor.z = _1254.z;
    OverlayLayer param_15 = OverlayLayer{ 655361u, 0.0, float2(1.0), float4(0.529411971569061279296875, 0.2823530137538909912109375, 0.0, 0.078429996967315673828125) };
    float3 param_16 = out.fragColor.xyz;
    GlobalData param_17 = globals;
    float3 _1273 = applyShapeOverlay(param_15, param_16, param_17);
    out.fragColor.x = _1273.x;
    out.fragColor.y = _1273.y;
    out.fragColor.z = _1273.z;
    OverlayLayer param_18 = OverlayLayer{ 196609u, -1.0, float2(1.0), float4(0.117646999657154083251953125, 0.5434830188751220703125, 0.67451000213623046875, 0.75686299800872802734375) };
    float3 param_19 = out.fragColor.xyz;
    GlobalData param_20 = globals;
    float3 _1293 = applyShapeOverlay(param_18, param_19, param_20);
    out.fragColor.x = _1293.x;
    out.fragColor.y = _1293.y;
    out.fragColor.z = _1293.z;
    OverlayLayer param_21 = OverlayLayer{ 131076u, -0.730000019073486328125, float2(5.69999980926513671875, 8.27999973297119140625), float4(1.0, 0.0, 0.0, 0.995999991893768310546875) };
    float3 param_22 = out.fragColor.xyz;
    GlobalData param_23 = globals;
    float3 _1314 = applyShapeOverlay(param_21, param_22, param_23);
    out.fragColor.x = _1314.x;
    out.fragColor.y = _1314.y;
    out.fragColor.z = _1314.z;
    OverlayLayer param_24 = OverlayLayer{ 65537u, -1.0, float2(1.0), float4(0.09890399873256683349609375, 0.605912029743194580078125, 0.960784018039703369140625, 0.16099999845027923583984375) };
    float3 param_25 = out.fragColor.xyz;
    GlobalData param_26 = globals;
    float3 _1334 = applyShapeOverlay(param_24, param_25, param_26);
    out.fragColor.x = _1334.x;
    out.fragColor.y = _1334.y;
    out.fragColor.z = _1334.z;
    OverlayLayer param_27 = OverlayLayer{ 65540u, 0.0900000035762786865234375, float2(10.0, -7.11999988555908203125), float4(0.0, 1.0, 0.087999999523162841796875, 0.5099999904632568359375) };
    float3 param_28 = out.fragColor.xyz;
    GlobalData param_29 = globals;
    float3 _1355 = applyShapeOverlay(param_27, param_28, param_29);
    out.fragColor.x = _1355.x;
    out.fragColor.y = _1355.y;
    out.fragColor.z = _1355.z;
    float _1363 = out.fragColor.w;
    float4 _1364 = out.fragColor;
    float3 _1366 = _1364.xyz * _1363;
    out.fragColor.x = _1366.x;
    out.fragColor.y = _1366.y;
    out.fragColor.z = _1366.z;
    out.fragColor *= (in.vTint / ghostTypeTint);
    return out;
}

