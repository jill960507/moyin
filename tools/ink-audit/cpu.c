// Replay the production f32 stamp stream. This is a CPU control, never a product path.
#include <stdint.h>
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
enum { W=640,H=600,A=W*H };
static uint8_t brush[4096],inset[257],coverage[257][256],dest[A],ref[A],nonzero[A];
static float stamps[100000][4];
static int k;
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1000.+t.tv_nsec*1e-6;}
static int edge(float x,int max){return x<=0?0:x>=max?max:(int)ceilf(x);}
static __attribute__((noinline)) long paint(int mode){
 memset(dest,0,A);long visits=0;
 for(int i=0;i<k;i++){
  float x=stamps[i][0],y=stamps[i][1],d=stamps[i][2];
  int l=stamps[i][3]*256;
  float m=d*inset[l]/64;
  int a=edge(x+m-.5f,W),b=edge(x+d-m-.5f,W),c=edge(y+m-.5f,H),e=edge(y+d-m-.5f,H);
  float u=64.f/d,h=(a+.5f-x)*u;
  uint8_t col[W];
  for(int j=a;j<b;j++,h+=u)col[j]=h<0?0:h>=64?63:(int)h;
  for(int r=c;r<e;r++){
   float t=(r+.5f-y)*u;int v=t<0?0:t>=64?63:(int)t;
   visits+=b-a;
   for(int j=a;j<b;j++){
    int p=r*W+j,o=coverage[l][brush[64*v+col[j]]];
    if(mode==0)dest[p]=o;
    else if(mode==1)dest[p]+=(o*(255-dest[p])+127)/255;
    else if(mode==2){if(o)dest[p]+=(o*(255-dest[p])+127)/255;}
    else {if(o)nonzero[p]=1;dest[p]+=!!o;}
   }
  }
 }
 return visits;
}
int main(void){
 FILE *f=fopen("stamps.bin","rb");k=fread(stamps,16,100000,f);fclose(f);
 f=fopen("alpha.bin","rb");if(fread(brush,1,4096,f)!=4096)return 1;fclose(f);
 f=fopen("ref.bin","rb");if(fread(ref,1,A,f)!=A)return 1;fclose(f);
 for(int l=0;l<=256;l++){
  inset[l]=32;
  for(int a=0;a<256;a++)coverage[l][a]=(a*l+10)/256;
  for(int j=0;j<4096;j++)if(coverage[l][brush[j]]){
   int a=j%64,b=j/64;
   int t=fmin(fmin(a,63-a),fmin(b,63-b));if(t<inset[l])inset[l]=t;
  }
 }
 long visits=paint(3);int covered=0;for(int i=0;i<A;i++)covered+=nonzero[i];fprintf(stderr,"%d stamps %ld visits %d covered\n",k,visits,covered);
 puts("round,mode,ms,checksum");
 for(int j=0;j<=30;j++)for(int i=0;i<3;i++){
  int mode=(i+j)%3;double t=now();paint(mode);double elapsed=now()-t;
  if(mode&&memcmp(dest,ref,A))return 2;
  int sum=0;for(int p=0;p<A;p++)sum+=dest[p];
  if(j)printf("%d,%d,%.6f,%d\n",j,mode,elapsed,sum);
 }
}
