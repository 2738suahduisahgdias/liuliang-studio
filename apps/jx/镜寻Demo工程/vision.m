#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <AVFoundation/AVFoundation.h>
int main(int argc, char **argv) {
 @autoreleasepool {
  if(argc!=5)return 1;
  NSURL *url=[NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]];
  AVAssetImageGenerator *reader=[[AVAssetImageGenerator alloc] initWithAsset:[AVURLAsset URLAssetWithURL:url options:nil]];
  reader.appliesPreferredTrackTransform=YES;
  reader.maximumSize=CGSizeMake(1920,1080);
  reader.requestedTimeToleranceBefore=kCMTimeZero;
  reader.requestedTimeToleranceAfter=CMTimeMake(1,5);
  double start=atof(argv[2]),end=atof(argv[3]),step=atof(argv[4]);
  if(step<1||end-start>1800)return 1;
  NSMutableArray *out=[NSMutableArray array];
  int count=0;
  for(double t=start;t<end;t+=step) @autoreleasepool {
   CMTime actual;
   CGImageRef img=[reader copyCGImageAtTime:CMTimeMakeWithSeconds(t,600) actualTime:&actual error:NULL];
   if(!img)continue;
   VNRecognizeTextRequest *req=[[VNRecognizeTextRequest alloc] init];
   req.recognitionLanguages=@[@"zh-Hans",@"en-US"];
   VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithCGImage:img options:@{}];
   BOOL ok=[handler performRequests:@[req] error:NULL];
   CGImageRelease(img);
   if(!ok)continue;
   count++;
   NSMutableArray *words=[NSMutableArray array];
   for(VNRecognizedTextObservation *r in req.results){
    NSString *word=[[r topCandidates:1] firstObject].string;
    if(word.length)[words addObject:word];
   }
   if(words.count)[out addObject:@{@"t":@(CMTimeGetSeconds(actual)),@"text":[words componentsJoinedByString:@" "]}];
  }
  if(!count)return 2;
  [[NSFileHandle fileHandleWithStandardOutput] writeData:[NSJSONSerialization dataWithJSONObject:out options:0 error:NULL]];
 }
 return 0;
}
