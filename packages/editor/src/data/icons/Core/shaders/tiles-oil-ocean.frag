#version 330

layout(std140) uniform EffectUniforms
{
    vec2 resolution;
    vec2 backgroundOffset;
    float padding_0;
    float timeRaw;
    float uTime;
    float zoom;
    vec4 uSpecularLightness;
    vec4 uFoamColor;
    float animationSpeed;
    float animationScale;
    float darkThreshold;
    float reflectionThreshold;
    float specularThreshold;
    float daytimeAlpha;
    uint isPuddle;
    float lightmapAlpha;
    int imageVariationsCount;
} _61;

uniform sampler2D waterMaskTexture;
uniform sampler2D noiseTexture;
uniform sampler2DArray imageTexture;
uniform sampler2DArray normalTexture;
uniform sampler2D gradientTexture;
uniform sampler2D mask1Texture;
uniform sampler2D mask2Texture;

in vec4 vColor;
in vec2 vUV;
layout(location = 0) out vec4 fragColor;
in vec4 maskUVs;
layout(location = 1) out vec4 lightColor;
float time;
float imageTexScale;
vec4 waterColour;

vec2 panningUVs(vec2 uv, vec2 speed, float time_1)
{
    return uv + sin(vec2(time_1) / speed);
}

float random(vec2 st)
{
    float s = dot(st, vec2(12.345600128173828125, 34.141498565673828125));
    return fract(sin(s) * 45678.8984375);
}

vec3 getRandomVariationUV(vec2 uv, int variationsCount)
{
    vec2 param = floor(uv);
    return vec3(uv, floor(random(param) * float(variationsCount)));
}

vec4 fetchImageTexture2(sampler2DArray tex, vec2 uvA, vec2 uvB)
{
    vec2 uv = mix(uvA, uvB, vec2(0.800000011920928955078125)) * 1.75;
    vec2 param = uv;
    int param_1 = _61.imageVariationsCount;
    return texture(tex, getRandomVariationUV(param, param_1));
}

vec3 overlay(vec3 image1, vec3 image2, float opacity)
{
    vec3 multiply = (image1 * 2.0) * image2;
    vec3 screen = vec3(1.0) - (((vec3(1.0) - image1) * 2.0) * (vec3(1.0) - image2));
    float threshold = step(dot(image1, vec3(0.2989999949932098388671875, 0.58700001239776611328125, 0.114000000059604644775390625)), 0.5);
    vec3 result = mix(screen, multiply, vec3(threshold));
    return mix(image1, result, vec3(opacity));
}

float fetchMaskTexture(sampler2D mask1Texture_1, sampler2D mask2Texture_1, vec4 maskUVs_1, float time_1)
{
    float mask = 1.0;
    vec2 mask1UV = maskUVs_1.xy;
    vec2 mask2UV = maskUVs_1.zw;
    if (mask1UV.x > (-1.0))
    {
        mask = texture(mask1Texture_1, mask1UV).x;
        if (mask2UV.x > (-1.0))
        {
            mask *= texture(mask2Texture_1, mask2UV).x;
        }
        else
        {
            if (mask2UV.x <= (-2.0))
            {
                float timeScale = (-mask2UV.x) - 2.0;
                float wave = (sin((time_1 * timeScale) + mask2UV.y) + 1.0) * 0.357142865657806396484375;
                mask = 1.0 - smoothstep(wave, wave + 0.300000011920928955078125, 1.0 - mask);
            }
        }
    }
    return mask;
}

void main()
{
    time = _61.uTime * 9.9999997473787516355514526367188e-06;
    imageTexScale = 5.0;
    waterColour = vColor;
    vec4 foamColor = _61.uFoamColor * 10.0;
    vec4 specularLightness = _61.uSpecularLightness * 10.0;
    float speedbase = 10.0 * _61.animationSpeed;
    vec2 uvDir1 = vec2(speedbase) / foamColor.xy;
    vec2 uvDir2 = vec2(speedbase) / specularLightness.xy;
    vec3 mask = texelFetch(waterMaskTexture, ivec2(gl_FragCoord.xy), 0).xyz;
    vec2 param = vUV;
    vec2 param_1 = uvDir1;
    float param_2 = time * 1000.0;
    vec2 panUVs = panningUVs(param, param_1, param_2);
    vec4 noiseImage0 = texture(noiseTexture, panUVs * _61.reflectionThreshold);
    vec4 noiseImage1 = texture(noiseTexture, (-panUVs) * _61.reflectionThreshold);
    vec2 uv1 = (vUV + (vec2(noiseImage0.x, noiseImage1.x) * 0.02099999971687793731689453125)) * (1.0 - (mask.y * 0.00025000001187436282634735107421875));
    vec2 param_3 = uv1;
    vec2 param_4 = uv1;
    vec4 tileImage = fetchImageTexture2(imageTexture, param_3, param_4);
    vec3 tileTexture = tileImage.xyz / vec3(tileImage.w * 1.7999999523162841796875);
    vec3 param_5 = tileTexture;
    vec3 param_6 = waterColour.xyz;
    float param_7 = 0.5;
    tileTexture = overlay(param_5, param_6, param_7);
    float tileHeight = tileImage.w - mask.y;
    vec2 param_8 = (uv1 + vec2(tileHeight / 30.0)) * _61.darkThreshold;
    vec2 param_9 = uvDir2;
    float param_10 = time * 1000.0;
    vec2 panUVs3 = panningUVs(param_8, param_9, param_10);
    vec2 param_11 = (uv1 + vec2(tileHeight / 30.0)) * _61.darkThreshold;
    vec2 param_12 = (-uvDir2) / vec2(1.0099999904632568359375);
    float param_13 = time * 1000.0;
    vec2 panUVs4 = panningUVs(param_11, param_12, param_13);
    vec4 noiseImage2 = texture(noiseTexture, panUVs3);
    vec4 noiseImage3 = texture(noiseTexture, panUVs4);
    vec2 param_14 = (uv1 + vec2(tileHeight / 20.0)) * 0.60000002384185791015625;
    vec2 param_15 = uvDir2;
    float param_16 = time * 1000.0;
    vec2 panUVs5 = panningUVs(param_14, param_15, param_16);
    vec2 param_17 = (uv1 + vec2(tileHeight / 20.0)) * 0.60000002384185791015625;
    vec2 param_18 = (-uvDir2) / vec2(1.0099999904632568359375);
    float param_19 = time * 1000.0;
    vec2 panUVs6 = panningUVs(param_17, param_18, param_19);
    vec4 noiseImage4 = texture(noiseTexture, panUVs5);
    vec4 noiseImage5 = texture(noiseTexture, panUVs6);
    float detailNoise = noiseImage4.y * noiseImage5.y;
    float maskNoise = noiseImage2.z * noiseImage3.y;
    mask *= (vec3(detailNoise) + (mask * 0.100000001490116119384765625));
    vec2 param_20 = uv1;
    vec2 param_21 = uv1;
    vec4 tileNormal = fetchImageTexture2(normalTexture, param_20, param_21);
    vec3 tileHighlight = clamp(pow(tileNormal.xyz, vec3(1.2000000476837158203125)), vec3(0.0), vec3(1.0));
    float tileHighlightMask = clamp(pow(noiseImage0.x * 2.0, 4.0), 0.0, 1.0);
    tileTexture = mix(tileTexture + tileHighlight, tileTexture, vec3(1.0 - (clamp(tileHighlightMask, 0.0, 1.0) * 0.5)));
    vec3 param_22 = vec3(detailNoise);
    vec3 param_23 = vec3(pow(tileHeight + (mask.y * 10.0), 1.0));
    float param_24 = 0.0;
    detailNoise = overlay(param_22, param_23, param_24).x;
    float oilMask = (1.5 * mix(clamp(1.0 - tileHeight, 0.0, 1.0) - clamp(tileHeight, 0.0, 1.0), 1.0 - tileHeight, 0.89999997615814208984375)) + (mask.y * 10.0);
    oilMask = mix(oilMask * pow(maskNoise, 1.0), oilMask, 0.0);
    vec3 gradientImage = pow(texture(gradientTexture, vec2(detailNoise, 10.0) * 5.0).xyz, vec3(1.2000000476837158203125));
    vec3 param_25 = tileTexture;
    vec3 param_26 = gradientImage;
    float param_27 = clamp(oilMask * 2.0, 0.0, 1.0) / _61.animationScale;
    vec4 finalColor = vec4(mix(overlay(param_25, param_26, param_27), tileTexture, vec3(0.0)), 1.0);
    fragColor = finalColor;
    vec4 param_28 = maskUVs;
    float param_29 = _61.timeRaw;
    fragColor *= fetchMaskTexture(mask1Texture, mask2Texture, param_28, param_29);
    lightColor = vec4(0.0, 0.0, 0.0, fragColor.w * _61.lightmapAlpha);
}

