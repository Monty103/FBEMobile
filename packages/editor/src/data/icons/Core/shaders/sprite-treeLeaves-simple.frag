#version 330

layout(std140) uniform fsConstants
{
    vec2 invLeafTexSize;
    vec2 strength;
    vec2 distort;
    vec2 speed;
    float time;
    float inverseExpectedUVDerivative;
    uint debug;
} _71;

uniform sampler2D texDistortion;
uniform sampler2D tex;

in vec4 vTint;
in vec2 vUVTexture;
in vec2 vUVDistortion;
layout(location = 0) out vec4 fragColor;
flat in float vColorGreyModifier;
layout(location = 1) out vec4 lightColor;
flat in uint vExtra;

vec2 distortLocalUV(vec2 localUV, vec2 offset, ivec2 atlasSizePixels)
{
    float localTime = _71.time + (((vTint.x + vTint.y) + vTint.z) * 5.0);
    vec2 distortion = vec2(offset.x * sin((offset.y * _71.distort.x) + (localTime * _71.speed.x)), offset.x * cos((offset.y * _71.distort.y) + (localTime * _71.speed.y)));
    vec2 localPixelXY = localUV * vec2(atlasSizePixels);
    distortion *= (dFdx(localPixelXY.x) * _71.inverseExpectedUVDerivative);
    return (floor(localPixelXY) + (distortion * _71.strength)) * _71.invLeafTexSize;
}

vec4 getLightColor(vec4 color, uint extra)
{
    vec4 _37;
    if ((extra & 48u) != 0u)
    {
        _37 = vec4(color.xyz, 0.0);
    }
    else
    {
        _37 = vec4(0.0, 0.0, 0.0, color.w);
    }
    return _37;
}

vec4 getFragColor(vec4 color, uint extra)
{
    bvec4 _64 = bvec4((extra & 16u) != 0u);
    return vec4(_64.x ? vec4(0.0).x : color.x, _64.y ? vec4(0.0).y : color.y, _64.z ? vec4(0.0).z : color.z, _64.w ? vec4(0.0).w : color.w);
}

void main()
{
    vec2 localUV = vUVTexture;
    vec2 distortion = vec2(0.0);
    if (any(notEqual(vUVDistortion, vec2(-1.0))))
    {
        vec2 param = localUV;
        vec2 param_1 = texture(texDistortion, vUVDistortion).xy;
        ivec2 param_2 = textureSize(tex, 0);
        localUV = distortLocalUV(param, param_1, param_2);
    }
    else
    {
        localUV = floor(localUV * vec2(textureSize(tex, 0))) * _71.invLeafTexSize;
    }
    fragColor = texture(tex, localUV);
    float alpha = fragColor.w;
    if (alpha <= 0.0)
    {
        discard;
    }
    else
    {
        vec3 grayscale = ((fragColor.xxx + fragColor.yyy) + fragColor.zzz) / vec3(4.0);
        vec4 _226 = fragColor;
        vec3 _231 = mix(grayscale, _226.xyz, vec3(vColorGreyModifier));
        fragColor.x = _231.x;
        fragColor.y = _231.y;
        fragColor.z = _231.z;
        fragColor *= vTint;
    }
    vec4 param_3 = fragColor;
    uint param_4 = vExtra;
    lightColor = getLightColor(param_3, param_4);
    vec4 param_5 = fragColor;
    uint param_6 = vExtra;
    fragColor = getFragColor(param_5, param_6);
}

