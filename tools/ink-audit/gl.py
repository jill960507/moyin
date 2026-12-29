# Linux Mesa surfaceless GLES3. One outstanding draw batch, force completion.
import os,ctypes as c,re,time,csv
os.environ.update(EGL_PLATFORM='surfaceless',LIBGL_ALWAYS_SOFTWARE='1',LP_NUM_THREADS='2')
e=c.CDLL('libEGL.so.1');g=c.CDLL('libGLESv2.so.2')
P=c.c_void_p;I=c.c_int
def arr(*a):return (I*len(a))(*a)
def obj(fn,*args):
 fn.restype=P
 x=fn(*args);assert x,hex(e.eglGetError());return P(x)
d=obj(e.eglGetDisplay,0)
assert e.eglInitialize(d,None,None)
cfg=P();n=I()
assert e.eglChooseConfig(d,arr(0x3033,1,0x3040,64,0x3021,8,0x3024,8,0x3023,8,0x3022,8,0x3038),c.byref(cfg),1,c.byref(n)) and n.value
s=obj(e.eglCreatePbufferSurface,d,cfg,arr(0x3057,640,0x3056,600,0x3038))
ctx=obj(e.eglCreateContext,d,cfg,None,arr(0x3098,3,0x3038))
assert e.eglMakeCurrent(d,s,s,ctx)
g.glGetString.restype=c.c_char_p
print(g.glGetString(0x1f01),g.glGetString(0x1f02))
src=open('b/docs/js/sprites.js').read()
prog=g.glCreateProgram()
for typ,key in [(35633,'vertex'),(35632,'fragment')]:
 shader=g.glCreateShader(typ)
 code=re.search('const '+key+' = `([^`]+)',src).group(1).encode()
 g.glShaderSource(shader,1,c.byref(c.c_char_p(code)),None);g.glCompileShader(shader)
 ok=I();g.glGetShaderiv(shader,35713,c.byref(ok));assert ok.value
 g.glAttachShader(prog,shader)
g.glLinkProgram(prog);g.glUseProgram(prog)
loc=lambda k:g.glGetUniformLocation(prog,k)
g.glUniform2f(loc(b'resolution'),c.c_float(640),c.c_float(600));g.glUniform1i(loc(b'trimmed'),1);g.glUniform1i(loc(b'brushInsets'),1)
alpha=open('alpha.bin','rb').read();bounds=[64]*257
for i,a in enumerate(alpha):
 if not a:continue
 x=i%64;y=i//64;t=(254+a)//a
 bounds[t]=min(bounds[t],max(0,2*min(x-1,62-x,y-1,62-y)))
for i in range(1,257):bounds[i]=min(bounds[i],bounds[i-1])
rgba=bytes((v*a+127)//255 for a in alpha for v in (31,32,35,255))
for i,tex,w,h,f,fmt,fil in [(0,rgba,64,64,6408,6408,9729),(1,bytes(bounds),257,1,33321,6403,9728)]:
 o=I();g.glGenTextures(1,c.byref(o));g.glActiveTexture(33984+i);g.glBindTexture(3553,o)
 for k in [10240,10241]:g.glTexParameteri(3553,k,fil)
 g.glTexImage2D(3553,0,f,w,h,0,fmt,5121,tex)
data=open('stamps.bin','rb').read()
buf=I();g.glGenBuffers(1,c.byref(buf));g.glBindBuffer(34962,buf);g.glBufferData(34962,len(data),data,35048)
g.glEnableVertexAttribArray(0);g.glVertexAttribPointer(0,4,5126,0,0,None);g.glVertexAttribDivisor(0,1)
g.glViewport(0,0,640,600);g.glBlendFunc(1,771)
assert not g.glGetError()
def now():return time.perf_counter_ns()/1e6
with open('gl.csv','w') as fp:
 log=csv.writer(fp);log.writerow(['round','mode','submit','wait','total'])
 modes=['clear','upload','discard','opaque','blend','stream','swap']
 for j in range(13):
  for mode in modes:
   (g.glEnable if mode in ('blend','stream') else g.glDisable)(3042)
   (g.glEnable if mode=='discard' else g.glDisable)(35977)
   g.glFinish();a=now()
   if mode=='swap':assert e.eglSwapBuffers(d,s)
   elif mode!='upload':g.glClear(16384)
   if mode in ('upload','stream'):g.glBufferSubData(34962,0,len(data),data)
   if mode in ('discard','opaque','blend','stream'):g.glDrawArraysInstanced(5,0,4,len(data)//16)
   b=now();g.glFinish();z=now()
   assert not g.glGetError()
   if j:log.writerow([j,mode,round(b-a,5),round(z-b,5),round(z-a,5)])
  modes.reverse()
 g.glDisable(35977);g.glEnable(3042);g.glDrawArraysInstanced(5,0,4,len(data)//16)
 pix=c.create_string_buffer(640*600*4);g.glReadPixels(0,0,640,600,6408,5121,pix)
 assert max(pix.raw[3::4])>0 and not g.glGetError()
