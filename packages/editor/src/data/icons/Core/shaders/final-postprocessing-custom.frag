#version 330

layout(std140) uniform fsConstants
{
    mat4 colorMatrix;
    float brightness;
    float contrast;
    float saturation;
    float factor;
    float summand;
} _129;

uniform sampler2D source;

in vec2 vUV;
layout(location = 0) out vec4 fragColor;

mat3 saturationMatrix(float saturation)
{
    float oneMinusSat = 1.0 - saturation;
    vec3 red = vec3(0.308600008487701416015625 * oneMinusSat);
    red.x += saturation;
    vec3 green = vec3(0.609399974346160888671875 * oneMinusSat);
    green.y += saturation;
    vec3 blue = vec3(0.08200000226497650146484375 * oneMinusSat);
    blue.z += saturation;
    return mat3(vec3(red), vec3(green), vec3(blue));
}

void brightnessAdjust(inout vec4 color, float b)
{
    vec4 _84 = color;
    vec3 _90 = pow(max(vec3(0.0), _84.xyz), vec3(1.0 - b));
    color.x = _90.x;
    color.y = _90.y;
    color.z = _90.z;
}

void contrastAdjust(inout vec4 color, float c)
{
    float t = 0.5 - (c * 0.5);
    vec4 _102 = color;
    vec3 _108 = (_102.xyz * c) + vec3(t);
    color.x = _108.x;
    color.y = _108.y;
    color.z = _108.z;
}

void main()
{
    vec4 color = texture(source, vUV);
    vec4 _135 = color;
    vec3 _145 = clamp(_129.colorMatrix * vec4(_135.xyz, 1.0), vec4(0.0), vec4(1.0)).xyz;
    color.x = _145.x;
    color.y = _145.y;
    color.z = _145.z;
    if (_129.saturation != 1.0)
    {
        float param = _129.saturation;
        vec4 _164 = color;
        vec3 _166 = saturationMatrix(param) * _164.xyz;
        color.x = _166.x;
        color.y = _166.y;
        color.z = _166.z;
    }
    vec4 param_1 = color;
    float param_2 = _129.brightness;
    brightnessAdjust(param_1, param_2);
    color = param_1;
    vec4 param_3 = color;
    float param_4 = _129.contrast;
    contrastAdjust(param_3, param_4);
    color = param_3;
    fragColor = color;
}

