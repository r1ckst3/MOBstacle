type Update = ((value: number) => void) | null | undefined;
type Stop = (() => void) | null | undefined;

export default class Transition {
    startValue = 0;
    endValue = 0;
    duration = 0;
    inProgress = false;
    startTime = 0;
    count = 0;
    updateFunction: Update;
    stopFunction: Stop;

    start(currentTime: number, updateFunction: Update, stopFunction: Stop,
            startValue: number, endValue: number, duration: number): void {
        this.startTime = currentTime;
        this.updateFunction = updateFunction;
        this.stopFunction = stopFunction;
        this.startValue = startValue;
        this.endValue = endValue;
        this.duration = duration;
        this.inProgress = true;
        this.count = 0;
    }

    step(currentTime: number): void {
        if(this.inProgress) {
            if(this.count > 0) {
                this.count -= 1;
            }
            else {
                let elapsed = currentTime - this.startTime;

                if(elapsed > this.duration) {
                    elapsed = this.duration;
                }

                const diff = this.endValue - this.startValue;
                let i = this.startValue + ((diff / this.duration) * elapsed);

                i = Math.round(i);

                if(elapsed === this.duration || i === this.endValue) {
                    this.stop();
                    if(this.stopFunction) {
                        this.stopFunction();
                    }
                }
                else if(this.updateFunction) {
                    this.updateFunction(i);
                }
            }
        }
    }

    restart(currentTime: number, startValue: number, endValue: number): void {
        this.start(currentTime, this.updateFunction, this.stopFunction, startValue, endValue, this.duration);
        this.step(currentTime);
    }

    stop(): void {
        this.inProgress = false;
    }
}
