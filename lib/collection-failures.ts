// Partial archive review alone is not a failed collection attempt.
export function isCollectionFailure(status:string,reason:string){
 if(/^(?:success|successful|ok|completed|no changes|not modified)$/i.test(status.trim()))return false;
 return /fail|error|blocked|forbidden|denied|unreachable|timeout|timed out|unavailable|rate.?limit|could not|unable to|connection refused|dns|certificate|http\s*(?:error\s*)?[45]\d\d/i.test(status+' '+reason);
}
