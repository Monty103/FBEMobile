#version 330

struct EffectData
{
    uint flags;
    uint radius;
    vec2 shift;
};

layout(std140) uniform EffectUniforms
{
    vec2 textureUVShift;
    vec2 textureUVSize;
    vec2 textureMaskUVShift;
    vec2 textureMaskUVSize;
    vec2 effectMaskUVShift;
    vec2 effectMaskUVSize;
    float opacity;
    float rotation;
    float zoom;
    uint flags;
    vec2 cloudOffset;
    vec2 podOffset;
    vec2 spawnOffset;
    vec2 texSize;
    vec2 resolution;
    vec2 distanceTravelled;
    EffectData effectData[2];
} _67;

uniform sampler2D cloudLayerEffectMask;
uniform sampler2D cloudLayerTextureMask;
uniform sampler2D cloudLayerTexture;

in vec2 vUV;
layout(location = 0) out vec4 fragColor;
in vec4 vColor;
uint maskAdvFlag;
uint quadTexFlag;
uint textureOriginType;

vec2 shiftOrigin(vec2 uv, uint originType)
{
    if (originType == 0u)
    {
        return uv + _67.podOffset;
    }
    if (originType == 2u)
    {
        return (uv + _67.podOffset) - _67.spawnOffset;
    }
    return uv;
}

vec2 rotate(vec2 uv)
{
    return uv * mat2(vec2(cos(_67.rotation), -sin(_67.rotation)), vec2(sin(_67.rotation), cos(_67.rotation)));
}

vec2 unpack2x16(uint value)
{
    return vec2(float(value & 65535u), float((value >> uint(16)) & 65535u)) * 0.001000000047497451305389404296875;
}

bool isStripe(uint effectFlags)
{
    return effectFlags == 5u;
}

bool isEuclidian(uint effectFlags)
{
    return (effectFlags == 1u) || (effectFlags == 3u);
}

bool isOutside(uint effectFlags)
{
    return ((effectFlags == 3u) || (effectFlags == 4u)) || (effectFlags == 5u);
}

bool isEffect(uint effectFlags)
{
    return effectFlags >= 1u;
}

bool isTexture(uint effectFlags)
{
    return (effectFlags == 6u) || (effectFlags == 7u);
}

vec2 remapUV(inout vec2 uv, vec2 uvShift, vec2 uvSize)
{
    uv = mod(uv, vec2(1.0));
    uv = (uv * uvSize) + uvShift;
    return uv;
}

float computeEffect(uint effectIndex, vec2 baseUV)
{
    uint effectFlags = _67.effectData[effectIndex].flags & 63u;
    uint effectOriginType = (_67.effectData[effectIndex].flags >> uint(12)) & 15u;
    uint param = _67.effectData[effectIndex].radius;
    vec2 effectRadiusUnpacked = unpack2x16(param);
    float effectRadiusMin = min(effectRadiusUnpacked.x, effectRadiusUnpacked.y);
    float effectRadiusMax = max(effectRadiusUnpacked.x, effectRadiusUnpacked.y);
    vec2 param_1 = baseUV;
    uint param_2 = effectOriginType;
    vec2 effectUV = shiftOrigin(param_1, param_2) + _67.effectData[effectIndex].shift;
    uint param_3 = effectFlags;
    float _314;
    if (isStripe(param_3))
    {
        _314 = effectUV.y;
    }
    else
    {
        _314 = effectUV.x;
    }
    effectUV.x = _314;
    uint param_4 = effectFlags;
    float _328;
    if (isEuclidian(param_4))
    {
        _328 = (length(effectUV) - effectRadiusMin) / (effectRadiusMax - effectRadiusMin);
    }
    else
    {
        _328 = max((abs(effectUV.x) - effectRadiusMin) / (effectRadiusMax - effectRadiusMin), (abs(effectUV.y) - effectRadiusMin) / (effectRadiusMax - effectRadiusMin));
    }
    float effectDistance = _328;
    effectDistance = clamp(effectDistance, 0.0, 1.0);
    float localEffect = min(1.0, effectDistance);
    uint param_5 = effectFlags;
    if (isOutside(param_5))
    {
        localEffect = 1.0 - localEffect;
    }
    uint param_6 = effectFlags;
    if (!isEffect(param_6))
    {
        localEffect = 1.0;
    }
    uint param_7 = effectFlags;
    if (isTexture(param_7))
    {
        vec2 effectTextureUV = (effectUV / vec2(effectRadiusMax)) + vec2(0.5);
        bool _394 = effectTextureUV.x >= 0.0;
        bool _400;
        if (_394)
        {
            _400 = effectTextureUV.y >= 0.0;
        }
        else
        {
            _400 = _394;
        }
        bool _406;
        if (_400)
        {
            _406 = effectTextureUV.x < 1.0;
        }
        else
        {
            _406 = _400;
        }
        bool _412;
        if (_406)
        {
            _412 = effectTextureUV.y < 1.0;
        }
        else
        {
            _412 = _406;
        }
        bool showTexture = _412;
        vec2 param_8 = effectTextureUV;
        vec2 param_9 = _67.effectMaskUVShift;
        vec2 param_10 = _67.effectMaskUVSize;
        vec2 _423 = remapUV(param_8, param_9, param_10);
        effectTextureUV = _423;
        vec4 maskTex = texture(cloudLayerEffectMask, effectTextureUV);
        float _435;
        if (showTexture)
        {
            _435 = maskTex.x;
        }
        else
        {
            _435 = float(effectFlags == 7u);
        }
        localEffect = _435;
    }
    return localEffect;
}

bool isAdvancedOpacityMask()
{
    return maskAdvFlag != 0u;
}

bool isQuadTex()
{
    return quadTexFlag != 0u;
}

vec2 randomQuad(vec2 uv)
{
    vec2 rand = floor(uv);
    rand = (((vec2(0.910000026226043701171875, 0.23000000417232513427734375) * log(vec2(1.0) + (rand * rand))) - (vec2(0.17000000178813934326171875, 0.3499999940395355224609375) * rand.yx)) + (vec2(0.23000000417232513427734375, 0.910000026226043701171875) * log(vec2(1.0) + (rand.yx * rand.yx)))) - (vec2(0.3499999940395355224609375, 0.17000000178813934326171875) * rand);
    rand = floor((rand - floor(rand)) * 2.0) * 0.5;
    return ((uv - floor(uv)) * 0.5) + rand;
}

void main()
{
    maskAdvFlag = (_67.flags & 128u) >> uint(7);
    quadTexFlag = (_67.flags & 64u) >> uint(6);
    textureOriginType = (_67.flags >> uint(8)) & 15u;
    vec2 samplingScale = _67.resolution / _67.texSize;
    vec2 baseUV = ((((vUV - vec2(0.5)) * samplingScale) / vec2(32.0 * _67.zoom)) * 32.0) * 0.5;
    vec2 param = baseUV;
    uint param_1 = textureOriginType;
    vec2 param_2 = shiftOrigin(param, param_1);
    vec2 textureUV = rotate(param_2);
    textureUV -= _67.distanceTravelled;
    textureUV -= _67.cloudOffset;
    uint param_3 = 0u;
    vec2 param_4 = baseUV;
    uint param_5 = 1u;
    vec2 param_6 = baseUV;
    float localEffect = min(computeEffect(param_3, param_4), computeEffect(param_5, param_6));
    float opacityBonus = isAdvancedOpacityMask() ? localEffect : 1.0;
    float intensityMultiplier = isAdvancedOpacityMask() ? 1.0 : localEffect;
    vec2 _509;
    if (isQuadTex())
    {
        vec2 param_7 = textureUV;
        _509 = randomQuad(param_7);
    }
    else
    {
        _509 = textureUV;
    }
    vec2 texUVnorm = _509;
    vec2 param_8 = texUVnorm;
    vec2 param_9 = _67.textureMaskUVShift;
    vec2 param_10 = _67.textureMaskUVSize;
    vec2 _528 = remapUV(param_8, param_9, param_10);
    vec2 maskUV = _528;
    vec2 param_11 = texUVnorm;
    vec2 param_12 = _67.textureUVShift;
    vec2 param_13 = _67.textureUVSize;
    vec2 _538 = remapUV(param_11, param_12, param_13);
    vec2 texUV = _538;
    vec4 cloudMasks = texture(cloudLayerTextureMask, maskUV);
    float cloudIntensity = clamp((2.0 * ((_67.opacity + opacityBonus) - 1.0)) - cloudMasks.x, 0.0, 1.0) * intensityMultiplier;
    vec4 cloudColor = texture(cloudLayerTexture, texUV);
    fragColor = cloudColor * clamp(cloudIntensity, 0.0, 1.0);
}

