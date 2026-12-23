#version 330

uniform sampler2D diffuseMap;

in vec2 vDiffuseUV;
layout(location = 0) out vec4 fragColor;

void main()
{
    vec4 color = texture(diffuseMap, vDiffuseUV);
    fragColor = vec4(0.0, 0.0, 0.0, color.w);
}

