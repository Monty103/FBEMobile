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
} _50;

uniform sampler2DArray imageTexture;
uniform sampler2D waterMaskTexture;
uniform sampler2D noiseTexture1;
uniform sampler2D noiseTexture2;
uniform sampler2D mask1Texture;
uniform sampler2D mask2Texture;

in vec2 vUV;
in vec4 maskUVs;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 lightColor;
in vec4 vColor;
float time;
float imageTexScale;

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

vec4 fetchImageTexture(vec2 uvA, vec2 uvB)
{
    vec2 uv = mix(uvA, uvB, vec2(_50.animationScale)) * 2.0;
    vec2 param = uv;
    int param_1 = _50.imageVariationsCount;
    return texture(imageTexture, getRandomVariationUV(param, param_1));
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
    time = _50.uTime * 9.9999997473787516355514526367188e-06;
    imageTexScale = 5.0;
    vec3 effectMask = texelFetch(waterMaskTexture, ivec2(gl_FragCoord.xy), 0).xyz;
    vec4 foamColor = _50.uFoamColor * 10.0;
    vec4 specularLightness = _50.uSpecularLightness * 10.0;
    float intensity = _50.animationScale;
    vec2 noiseUV = vUV * _50.reflectionThreshold;
    float speedbase = 10.0 * _50.animationSpeed;
    vec2 uvDir2 = vec2(speedbase) / specularLightness.xy;
    vec2 uvDir1 = vec2(speedbase) / foamColor.xy;
    vec2 param = noiseUV;
    vec2 param_1 = uvDir1;
    float param_2 = time * 200.0;
    vec2 warpUV1 = panningUVs(param, param_1, param_2);
    vec2 param_3 = noiseUV;
    vec2 param_4 = uvDir2;
    float param_5 = time * 200.0;
    vec2 warpUV2 = panningUVs(param_3, param_4, param_5);
    vec2 _noise1 = texture(noiseTexture1, warpUV1).xy;
    vec2 _noise2 = texture(noiseTexture1, warpUV2).xy;
    vec2 uv1 = mix(vec2(_noise1.x, _noise2.x), vUV, vec2(intensity));
    vec2 uv2 = mix(vec2(_noise2.x, _noise1.x), vUV, vec2(intensity));
    vec2 uv3 = vec2(_noise2.y, _noise1.y);
    float _noise3 = texture(noiseTexture2, (uv2 * 3.0) + uv3).x;
    vec2 param_6 = uv1;
    vec2 param_7 = vUV + vec2(0.300000011920928955078125);
    vec2 param_8 = uv2;
    vec2 param_9 = vUV;
    vec4 finalimage = mix(fetchImageTexture(param_6, param_7), fetchImageTexture(param_8, param_9), vec4(clamp(_noise3, 0.0, 1.0)));
    vec4 colour = vec4(0.0);
    vec2 _342 = (finalimage.xy * (0.75 * _50.specularThreshold)) * vec2(2.0 * effectMask.z, effectMask.z);
    colour.x = _342.x;
    colour.y = _342.y;
    vec4 _359 = colour;
    vec2 _361 = _359.xy + (vec2(effectMask.z, 0.5 * effectMask.z) * (0.75 * _50.darkThreshold));
    colour.x = _361.x;
    colour.y = _361.y;
    colour += finalimage;
    colour *= (1.0 - effectMask.y);
    vec4 param_10 = maskUVs;
    float param_11 = _50.timeRaw;
    float maskValue = fetchMaskTexture(mask1Texture, mask2Texture, param_10, param_11);
    fragColor = colour * maskValue;
    float light = max(colour.x, max(colour.y, colour.z));
    light = clamp(light + ((colour.x + colour.y) + colour.z), 0.0, 1.0);
    lightColor = vec4(light, light * 0.699999988079071044921875, light * 0.5, _50.lightmapAlpha) * maskValue;
}

