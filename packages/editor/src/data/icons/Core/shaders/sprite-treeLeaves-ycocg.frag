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
} _125;

uniform sampler2D texDistortion;
uniform sampler2D tex;
uniform sampler2D texAlpha;

in vec4 vTint;
in vec2 vUVTexture;
in vec2 vUVDistortion;
layout(location = 0) out vec4 fragColor;
flat in float vColorGreyModifier;
layout(location = 1) out vec4 lightColor;
flat in uint vExtra;

vec2 distortLocalUV(vec2 localUV, vec2 offset, ivec2 atlasSizePixels)
{
    float localTime = _125.time + (((vTint.x + vTint.y) + vTint.z) * 5.0);
    vec2 distortion = vec2(offset.x * sin((offset.y * _125.distort.x) + (localTime * _125.speed.x)), offset.x * cos((offset.y * _125.distort.y) + (localTime * _125.speed.y)));
    vec2 localPixelXY = localUV * vec2(atlasSizePixels);
    distortion *= (dFdx(localPixelXY.x) * _125.inverseExpectedUVDerivative);
    return (floor(localPixelXY) + (distortion * _125.strength)) * _125.invLeafTexSize;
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

vec4 getLightColor(vec4 color, uint extra)
{
    vec4 _93;
    if ((extra & 48u) != 0u)
    {
        _93 = vec4(color.xyz, 0.0);
    }
    else
    {
        _93 = vec4(0.0, 0.0, 0.0, color.w);
    }
    return _93;
}

vec4 getFragColor(vec4 color, uint extra)
{
    bvec4 _118 = bvec4((extra & 16u) != 0u);
    return vec4(_118.x ? vec4(0.0).x : color.x, _118.y ? vec4(0.0).y : color.y, _118.z ? vec4(0.0).z : color.z, _118.w ? vec4(0.0).w : color.w);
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
        localUV = floor(localUV * vec2(textureSize(tex, 0))) * _125.invLeafTexSize;
    }
    vec2 dUVdx = dFdx(localUV);
    vec2 dUVdy = dFdy(localUV);
    float alpha = textureGrad(texAlpha, localUV, dUVdx, dUVdy).x;
    if (alpha <= 0.0)
    {
        discard;
    }
    else
    {
        vec4 yCoCg = textureGrad(tex, localUV, dUVdx, dUVdy);
        vec4 param_3 = yCoCg;
        float param_4 = alpha;
        fragColor = YCoCgToRGB(param_3, param_4);
        vec3 grayscale = ((fragColor.xxx + fragColor.yyy) + fragColor.zzz) / vec3(4.0);
        vec4 _296 = fragColor;
        vec3 _301 = mix(grayscale, _296.xyz, vec3(vColorGreyModifier));
        fragColor.x = _301.x;
        fragColor.y = _301.y;
        fragColor.z = _301.z;
        fragColor *= vTint;
    }
    vec4 param_5 = fragColor;
    uint param_6 = vExtra;
    lightColor = getLightColor(param_5, param_6);
    vec4 param_7 = fragColor;
    uint param_8 = vExtra;
    fragColor = getFragColor(param_7, param_8);
}

