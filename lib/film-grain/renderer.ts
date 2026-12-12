import { resolveGrain, type FilmGrainOptions } from './config';
import { vertex, emulsion, scan } from './shaders';

export function createGrainRenderer(
  canvas: HTMLCanvasElement,
  options?: FilmGrainOptions,
) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
  });
  if (!gl) throw new Error('WebGL 2 unavailable');
  const config = resolveGrain(options);
  const shaders: WebGLShader[] = [];
  const programs: WebGLProgram[] = [];
  const textures: WebGLTexture[] = [];
  const buffers: WebGLFramebuffer[] = [];
  const dispose = () => {
    shaders.forEach((value) => gl.deleteShader(value));
    programs.forEach((value) => gl.deleteProgram(value));
    textures.forEach((value) => gl.deleteTexture(value));
    buffers.forEach((value) => gl.deleteFramebuffer(value));
  };
  try {
    const program = (fragment: string, names: string[]) => {
      const output = gl.createProgram()!;
      programs.push(output);
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const shader = gl.createShader(type)!;
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw new Error(gl.getShaderInfoLog(shader) ?? 'Grain shader failed');
        gl.attachShader(output, shader);
      }
      gl.linkProgram(output);
      if (!gl.getProgramParameter(output, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(output) ?? 'Grain program failed');
      return {
        program: output,
        uniforms: Object.fromEntries(
          names.map((name) => [name, gl.getUniformLocation(output, name)]),
        ),
      };
    };
    const grain = program(emulsion, [
      'image',
      'resolution',
      'radii',
      'strength',
      'response',
      'seed',
      'frame',
      'monochrome',
      'gauge',
    ]);
    const optics = program(scan, ['image', 'direction', 'softness']);
    const texture = () => {
      const output = gl.createTexture()!;
      textures.push(output);
      gl.bindTexture(gl.TEXTURE_2D, output);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return output;
    };
    const source = texture();
    const targets = [texture(), texture()] as const;
    const framebuffers = targets.map((target) => {
      const output = gl.createFramebuffer()!;
      buffers.push(output);
      gl.bindFramebuffer(gl.FRAMEBUFFER, output);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        target,
        0,
      );
      return output;
    });
    const floatTargets = Boolean(
      gl.getExtension('EXT_color_buffer_float') &&
      gl.getExtension('OES_texture_float_linear'),
    );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.useProgram(grain.program);
    const u = grain.uniforms;
    gl.uniform1i(u.image!, 0);
    gl.uniform3fv(u.radii!, config.size);
    gl.uniform3fv(u.strength!, config.strength);
    gl.uniform3fv(u.response!, config.response);
    gl.uniform1ui(u.seed!, config.seed);
    gl.uniform1i(u.monochrome!, config.monochrome ? 1 : 0);
    gl.uniform1f(u.gauge!, config.gauge);
    gl.useProgram(optics.program);
    gl.uniform1i(optics.uniforms.image!, 0);

    return {
      dispose,
      render(video: HTMLVideoElement, frame: number) {
        const width = Math.max(
          2,
          Math.min(
            1920,
            video.videoWidth,
            Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)),
          ),
        );
        const height = Math.max(
          2,
          Math.round((width * video.videoHeight) / video.videoWidth),
        );
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          targets.forEach((target, index) => {
            gl.bindTexture(gl.TEXTURE_2D, target);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              floatTargets ? gl.RGBA16F : gl.RGBA,
              width,
              height,
              0,
              gl.RGBA,
              floatTargets ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
              null,
            );
            gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[index]!);
            if (
              gl.checkFramebufferStatus(gl.FRAMEBUFFER) !==
              gl.FRAMEBUFFER_COMPLETE
            )
              throw new Error('Grain framebuffer unavailable');
          });
        }
        gl.viewport(0, 0, width, height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, source);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          video,
        );
        gl.useProgram(grain.program);
        gl.uniform2f(u.resolution!, width, height);
        gl.uniform1ui(u.frame!, frame >>> 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[0]!);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(optics.program);
        gl.uniform1f(
          optics.uniforms.softness!,
          (config.softness * width) / config.gauge,
        );
        gl.bindTexture(gl.TEXTURE_2D, targets[0]);
        gl.uniform2f(optics.uniforms.direction!, 1 / width, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[1]!);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, targets[1]);
        gl.uniform2f(optics.uniforms.direction!, 0, 1 / height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
          throw new Error('Grain renderer unavailable');
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
