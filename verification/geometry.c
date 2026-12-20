#include "shore_sweep.h"
#define CHECK(e) do{ if(!(e))return -__LINE__; }while(0)
__attribute__((export_name("check"))) int check(int round) {
    int n=0;
    shore_sweep_t s;
    for(unsigned w=128;w<=1024;w++){
        for(unsigned h=128;h<=1024;h++){
            bool valid=w*h<=655360&&w*10<=h*28&&h*10<=w*28&&(!round||w==h);
            CHECK(valid==shore_sweep_init(&s,w,h,round));
            if(!valid)continue;
            ++n;
            CHECK(s.total&&s.total<=225&&s.rim_total<s.total);
            unsigned edge=0;
            for(unsigned i=0;i<s.total;i++){
                int x,y;
                CHECK(shore_sweep_center(&s,i,&x,&y));
                CHECK(shore_sweep_zone(&s,x,y)==(int)i);
                CHECK(shore_sweep_status(&s,i)==0);
                if(shore_sweep_rim(&s,i))edge++;
            }
            CHECK(edge==s.rim_total);
            CHECK(shore_sweep_zone(&s,w/2,h/2)==(round?0:s.total/2));
            CHECK(shore_sweep_zone(&s,-1,0)<0&&shore_sweep_zone(&s,w,0)<0);
        }
    }
    return n;
}
